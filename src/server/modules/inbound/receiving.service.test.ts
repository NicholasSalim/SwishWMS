import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { AppError } from "@/lib/errors";
import type { AuthenticatedActor } from "@/server/security/rbac";
import {
  cancelReceiving,
  confirmGrn,
  createDiscrepancy,
  createReceiving,
  recordReceivingItem,
  resolveDiscrepancy,
  reverseGrn,
} from "./receiving.service";

const META = { ipAddress: "127.0.0.1", userAgent: "vitest" };

function makeActor(
  overrides: Partial<AuthenticatedActor> = {},
): AuthenticatedActor {
  return {
    userId: "user-rcv",
    employeeCode: "EMP-0002",
    email: "rcv@example.com",
    fullName: "Receiving Staff",
    mustChangePassword: false,
    roles: ["RECEIVING_STAFF"],
    permissions: new Set([
      "receiving:execute",
      "grn:confirm",
      "discrepancy:create",
      "discrepancy:approve",
    ]),
    warehouseIds: new Set(["wh-1"]),
    ...overrides,
  };
}

describe("receiving.service (receiving, discrepancies & GRN confirmation)", () => {
  it("rejects starting receiving for non-ARRIVED delivery or non-RECEIVING location", async () => {
    const scheduledDb = {
      inboundDelivery: {
        findUnique: vi.fn(async () => ({
          id: "del-1",
          code: "INB-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "SCHEDULED",
          warehouse: { id: "wh-1", code: "WH01", timezone: "Asia/Jakarta" },
          purchaseOrder: { items: [] },
        })),
      },
    } as unknown as PrismaClient;

    await expect(
      createReceiving(
        makeActor(),
        { inboundDeliveryId: "del-1", receivingLocationId: "loc-rcv" },
        META,
        scheduledDb,
      ),
    ).rejects.toThrow(AppError);

    const wrongLocTypeDb = {
      inboundDelivery: {
        findUnique: vi.fn(async () => ({
          id: "del-1",
          code: "INB-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "ARRIVED",
          warehouse: { id: "wh-1", code: "WH01", timezone: "Asia/Jakarta" },
          purchaseOrder: { items: [] },
        })),
      },
      location: {
        findUnique: vi.fn(async () => ({
          id: "loc-bin",
          warehouseId: "wh-1",
          type: "STORAGE",
          isActive: true,
        })),
      },
    } as unknown as PrismaClient;

    await expect(
      createReceiving(
        makeActor(),
        { inboundDeliveryId: "del-1", receivingLocationId: "loc-bin" },
        META,
        wrongLocTypeDb,
      ),
    ).rejects.toThrow(AppError);
  });

  it("rejects recording quarantine qty when receiving has no quarantine location", async () => {
    const mockDb = {
      receiving: {
        findUnique: vi.fn(async () => ({
          id: "rcv-1",
          code: "RCV-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "IN_PROGRESS",
          quarantineLocationId: null,
        })),
      },
    } as unknown as PrismaClient;

    await expect(
      recordReceivingItem(
        makeActor(),
        "rcv-1",
        {
          purchaseOrderItemId: "poi-1",
          goodBaseQty: 10,
          quarantineBaseQty: 2,
        },
        META,
        mockDb,
      ),
    ).rejects.toThrow(AppError);
  });

  it("blocks GRN confirmation while open discrepancies exist", async () => {
    const mockTx = {
      receiving: {
        findUnique: vi.fn(async () => ({
          id: "rcv-1",
          code: "RCV-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "IN_PROGRESS",
          receivingLocationId: "loc-rcv",
          quarantineLocationId: "loc-qrt",
          warehouse: { id: "wh-1", code: "WH01", timezone: "Asia/Jakarta" },
          inboundDelivery: { id: "del-1", purchaseOrderId: "po-1" },
          items: [
            {
              id: "ri-1",
              purchaseOrderItemId: "poi-1",
              productId: "prod-1",
              expectedBaseQty: 10,
              goodBaseQty: 10,
              quarantineBaseQty: 0,
            },
          ],
          grn: null,
          discrepancies: [
            {
              id: "disc-open-1",
              status: "OPEN",
              type: "SHORTAGE",
              productId: "prod-1",
              actualQty: 8,
            },
          ],
        })),
      },
    };
    const mockDb = {
      $transaction: vi.fn(async (fn: (tx: typeof mockTx) => Promise<unknown>) =>
        fn(mockTx),
      ),
    } as unknown as PrismaClient;

    await expect(
      confirmGrn(makeActor(), "rcv-1", {}, META, mockDb),
    ).rejects.toThrow(AppError);
  });

  it("returns existing GRN idempotently when already CONFIRMED", async () => {
    const existingGrn = {
      id: "grn-1",
      code: "GRN-WH01-202612-0001",
      warehouseId: "wh-1",
      receivingId: "rcv-1",
      confirmedById: "user-rcv",
      confirmedAt: new Date(),
      notes: null,
    };
    const mockTx = {
      receiving: {
        findUnique: vi.fn(async () => ({
          id: "rcv-1",
          code: "RCV-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "CONFIRMED",
          receivingLocationId: "loc-rcv",
          quarantineLocationId: null,
          warehouse: { id: "wh-1", code: "WH01", timezone: "Asia/Jakarta" },
          inboundDelivery: { id: "del-1", purchaseOrderId: "po-1" },
          items: [],
          grn: existingGrn,
          discrepancies: [],
        })),
      },
    };
    const mockDb = {
      $transaction: vi.fn(async (fn: (tx: typeof mockTx) => Promise<unknown>) =>
        fn(mockTx),
      ),
    } as unknown as PrismaClient;

    const result = await confirmGrn(makeActor(), "rcv-1", {}, META, mockDb);
    expect(result.duplicated).toBe(true);
    expect(result.grn.code).toBe("GRN-WH01-202612-0001");
  });

  it("confirms GRN atomically, posts AVAILABLE & QUARANTINE stock, and sets PO PARTIALLY_RECEIVED", async () => {
    const postedMovements: Array<{ status: string; qtyDelta: number; locationId: string }> = [];
    let updatedPoStatus = "";
    let updatedDeliveryStatus = "";

    const mockTx = {
      receiving: {
        findUnique: vi.fn(async () => ({
          id: "rcv-1",
          code: "RCV-WH01-202612-0001",
          warehouseId: "wh-1",
          inboundDeliveryId: "del-1",
          status: "IN_PROGRESS",
          receivingLocationId: "loc-rcv",
          quarantineLocationId: "loc-qrt",
          warehouse: { id: "wh-1", code: "WH01", timezone: "Asia/Jakarta" },
          inboundDelivery: { id: "del-1", purchaseOrderId: "po-1" },
          items: [
            {
              id: "ri-1",
              purchaseOrderItemId: "poi-1",
              productId: "prod-1",
              expectedBaseQty: 100,
              goodBaseQty: 30,
              quarantineBaseQty: 5,
            },
          ],
          grn: null,
          discrepancies: [],
        })),
        update: vi.fn(async () => ({})),
      },
      documentSequence: {
        upsert: vi.fn(async () => ({ lastNumber: 1 })),
      },
      goodsReceiptNote: {
        create: vi.fn(async ({ data }: { data: { code: string } }) => ({
          id: "grn-1",
          code: data.code,
          confirmedAt: new Date(),
        })),
      },
      inventoryMovement: {
        findUnique: vi.fn(async () => null),
        create: vi.fn(async ({ data }: { data: { status: string; qtyDelta: number; locationId: string } }) => {
          postedMovements.push({
            status: data.status,
            qtyDelta: data.qtyDelta,
            locationId: data.locationId,
          });
          return { id: `mov-${postedMovements.length}`, ...data };
        }),
      },
      location: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
          id: where.id,
          warehouseId: "wh-1",
        })),
      },
      inventoryBalance: {
        upsert: vi.fn(async () => ({ id: "bal-1" })),
        findUnique: vi.fn(async () => ({
          id: "bal-1",
          qtyOnHand: 0,
          qtyReserved: 0,
        })),
        update: vi.fn(async ({ data }: { data: { qtyOnHand: number } }) => ({
          id: "bal-1",
          qtyOnHand: data.qtyOnHand,
          qtyReserved: 0,
        })),
      },
      purchaseOrderItem: {
        update: vi.fn(async () => ({})),
        findMany: vi.fn(async () => [
          { orderedBaseQty: 100, receivedBaseQty: 35 },
        ]),
      },
      purchaseOrder: {
        update: vi.fn(async ({ data }: { data: { status: string } }) => {
          updatedPoStatus = data.status;
          return {};
        }),
      },
      inboundDelivery: {
        update: vi.fn(async ({ data }: { data: { status: string } }) => {
          updatedDeliveryStatus = data.status;
          return {};
        }),
      },
      auditLog: { create: vi.fn(async () => ({})) },
    };

    const mockDb = {
      $transaction: vi.fn(async (fn: (tx: typeof mockTx) => Promise<unknown>) =>
        fn(mockTx),
      ),
    } as unknown as PrismaClient;

    const result = await confirmGrn(makeActor(), "rcv-1", {}, META, mockDb);

    expect(result.duplicated).toBe(false);
    expect(result.grn.code).toMatch(/^GRN-WH01-\d{6}-0001$/);
    expect(postedMovements).toEqual([
      { status: "AVAILABLE", qtyDelta: 30, locationId: "loc-rcv" },
      { status: "QUARANTINE", qtyDelta: 5, locationId: "loc-qrt" },
    ]);
    expect(updatedPoStatus).toBe("PARTIALLY_RECEIVED");
    expect(updatedDeliveryStatus).toBe("COMPLETED");
  });

  it("enforces separation of duties on discrepancy resolution", async () => {
    const mockTx = {
      discrepancy: {
        update: vi.fn(async ({ data }: { data: { status: string } }) => ({
          id: "disc-1",
          status: data.status,
          resolvedAt: new Date(),
        })),
      },
      auditLog: { create: vi.fn(async () => ({})) },
    };

    const mockDb = {
      discrepancy: {
        findUnique: vi.fn(async () => ({
          id: "disc-1",
          warehouseId: "wh-1",
          status: "OPEN",
          reportedById: "user-rcv",
        })),
      },
      $transaction: vi.fn(async (fn: (tx: typeof mockTx) => Promise<unknown>) =>
        fn(mockTx),
      ),
    } as unknown as PrismaClient;

    // Reporter trying to approve their own discrepancy must fail
    await expect(
      resolveDiscrepancy(
        makeActor({ userId: "user-rcv" }),
        "disc-1",
        { decision: "APPROVED" },
        META,
        mockDb,
      ),
    ).rejects.toThrow(AppError);

    // Different authorized manager succeeds
    const resolved = await resolveDiscrepancy(
      makeActor({ userId: "user-mgr", roles: ["WAREHOUSE_MANAGER"] }),
      "disc-1",
      { decision: "APPROVED", resolutionNote: "Verified with supplier" },
      META,
      mockDb,
    );
    expect(resolved.status).toBe("APPROVED");
  });

  it("skips already-fulfilled PO lines when creating a follow-up receiving session", async () => {
    let createdItems: Array<{ purchaseOrderItemId: string; expectedBaseQty: number }> = [];
    const mockTx = {
      inboundDelivery: {
        findUnique: vi.fn(async () => ({ status: "ARRIVED" })),
        update: vi.fn(async () => ({})),
      },
      documentSequence: {
        upsert: vi.fn(async () => ({ lastNumber: 2 })),
      },
      receiving: {
        create: vi.fn(
          async ({
            data,
          }: {
            data: {
              code: string;
              warehouseId: string;
              items: {
                create: Array<{
                  purchaseOrderItemId: string;
                  expectedBaseQty: number;
                }>;
              };
            };
          }) => {
            createdItems = data.items.create;
            return {
              id: "rcv-2",
              code: data.code,
              status: "IN_PROGRESS",
              warehouseId: data.warehouseId,
            };
          },
        ),
      },
      auditLog: { create: vi.fn(async () => ({})) },
    };

    const mockDb = {
      inboundDelivery: {
        findUnique: vi.fn(async () => ({
          id: "del-2",
          code: "INB-WH01-202612-0002",
          warehouseId: "wh-1",
          status: "ARRIVED",
          warehouse: { id: "wh-1", code: "WH01", timezone: "Asia/Jakarta" },
          purchaseOrder: {
            items: [
              {
                id: "poi-done",
                productId: "prod-1",
                orderedBaseQty: 10,
                receivedBaseQty: 10,
              },
              {
                id: "poi-remaining",
                productId: "prod-2",
                orderedBaseQty: 10,
                receivedBaseQty: 0,
              },
            ],
          },
        })),
      },
      location: {
        findUnique: vi.fn(async () => ({
          id: "loc-rcv",
          warehouseId: "wh-1",
          type: "RECEIVING",
          isActive: true,
        })),
      },
      $transaction: vi.fn(async (fn: (tx: typeof mockTx) => Promise<unknown>) =>
        fn(mockTx),
      ),
    } as unknown as PrismaClient;

    await createReceiving(
      makeActor(),
      { inboundDeliveryId: "del-2", receivingLocationId: "loc-rcv" },
      META,
      mockDb,
    );

    expect(createdItems).toEqual([
      expect.objectContaining({
        purchaseOrderItemId: "poi-remaining",
        expectedBaseQty: 10,
      }),
    ]);
  });

  it("blocks GRN confirmation on over-receiving unless an approved EXCESS discrepancy covers it", async () => {
    const makeTx = (
      discrepancies: Array<{
        id: string;
        status: string;
        type: string;
        productId: string;
        actualQty: number;
      }>,
    ) => ({
      receiving: {
        findUnique: vi.fn(async () => ({
          id: "rcv-over",
          code: "RCV-WH01-202612-0003",
          warehouseId: "wh-1",
          inboundDeliveryId: "del-3",
          status: "IN_PROGRESS",
          receivingLocationId: "loc-rcv",
          quarantineLocationId: null,
          warehouse: { id: "wh-1", code: "WH01", timezone: "Asia/Jakarta" },
          inboundDelivery: { id: "del-3", purchaseOrderId: "po-1" },
          items: [
            {
              id: "ri-over",
              purchaseOrderItemId: "poi-1",
              productId: "prod-1",
              expectedBaseQty: 10,
              goodBaseQty: 12,
              quarantineBaseQty: 0,
            },
          ],
          grn: null,
          discrepancies,
        })),
        update: vi.fn(async () => ({})),
      },
      documentSequence: {
        upsert: vi.fn(async () => ({ lastNumber: 3 })),
      },
      goodsReceiptNote: {
        create: vi.fn(async ({ data }: { data: { code: string } }) => ({
          id: "grn-3",
          code: data.code,
          confirmedAt: new Date(),
        })),
      },
      inventoryMovement: {
        findUnique: vi.fn(async () => null),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
          id: "mov-1",
          ...data,
        })),
      },
      location: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
          id: where.id,
          warehouseId: "wh-1",
        })),
      },
      inventoryBalance: {
        upsert: vi.fn(async () => ({ id: "bal-1" })),
        findUnique: vi.fn(async () => ({
          id: "bal-1",
          qtyOnHand: 0,
          qtyReserved: 0,
        })),
        update: vi.fn(async ({ data }: { data: { qtyOnHand: number } }) => ({
          id: "bal-1",
          qtyOnHand: data.qtyOnHand,
          qtyReserved: 0,
        })),
      },
      purchaseOrderItem: {
        update: vi.fn(async () => ({})),
        findMany: vi.fn(async () => [
          { orderedBaseQty: 10, receivedBaseQty: 12 },
        ]),
      },
      purchaseOrder: { update: vi.fn(async () => ({})) },
      inboundDelivery: { update: vi.fn(async () => ({})) },
      auditLog: { create: vi.fn(async () => ({})) },
    });

    // Without approved OVERAGE discrepancy -> blocked
    const txNoApproval = makeTx([]);
    await expect(
      confirmGrn(
        makeActor(),
        "rcv-over",
        {},
        META,
        {
          $transaction: vi.fn(async (fn: (tx: typeof txNoApproval) => Promise<unknown>) =>
            fn(txNoApproval),
          ),
        } as unknown as PrismaClient,
      ),
    ).rejects.toThrow(AppError);

    // With approved EXCESS discrepancy covering actualQty=12 -> succeeds
    const txApproved = makeTx([
      {
        id: "disc-ovr-1",
        status: "APPROVED",
        type: "EXCESS",
        productId: "prod-1",
        actualQty: 12,
      },
    ]);
    const result = await confirmGrn(
      makeActor(),
      "rcv-over",
      {},
      META,
      {
        $transaction: vi.fn(async (fn: (tx: typeof txApproved) => Promise<unknown>) =>
          fn(txApproved),
        ),
      } as unknown as PrismaClient,
    );
    expect(result.duplicated).toBe(false);
  });

  it("enforces discrepancy type-vs-quantity rules and anchors expectedQty to the receiving line", async () => {
    const makeDiscDb = (openDiscrepancies: Array<{ productId: string; type: string }> = []) =>
      ({
        receiving: {
          findUnique: vi.fn(async () => ({
            id: "rcv-1",
            code: "RCV-WH01-202612-0001",
            warehouseId: "wh-1",
            status: "IN_PROGRESS",
            items: [{ productId: "prod-1", expectedBaseQty: 10 }],
            discrepancies: openDiscrepancies,
          })),
        },
        product: {
          findUnique: vi.fn(async () => ({ id: "prod-1", baseUom: "PCS" })),
        },
        $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            discrepancy: {
              create: vi.fn(async () => ({
                id: "disc-new",
                type: "SHORTAGE",
                status: "OPEN",
              })),
            },
            auditLog: { create: vi.fn(async () => ({})) },
          }),
        ),
      }) as unknown as PrismaClient;

    // SHORTAGE with actualQty >= expectedQty -> rejected
    await expect(
      createDiscrepancy(
        makeActor(),
        {
          receivingId: "rcv-1",
          productId: "prod-1",
          type: "SHORTAGE",
          expectedQty: 10,
          actualQty: 11,
          description: "Invalid shortage with excess actual",
        },
        META,
        makeDiscDb(),
      ),
    ).rejects.toThrow(AppError);

    // EXCESS with actualQty <= expectedQty -> rejected
    await expect(
      createDiscrepancy(
        makeActor(),
        {
          receivingId: "rcv-1",
          productId: "prod-1",
          type: "EXCESS",
          expectedQty: 10,
          actualQty: 10,
          description: "Invalid excess equal to expected",
        },
        META,
        makeDiscDb(),
      ),
    ).rejects.toThrow(AppError);

    // DAMAGED with actualQty > expectedQty -> rejected
    await expect(
      createDiscrepancy(
        makeActor(),
        {
          receivingId: "rcv-1",
          productId: "prod-1",
          type: "DAMAGED",
          expectedQty: 10,
          actualQty: 11,
          description: "Damaged exceeds expected",
        },
        META,
        makeDiscDb(),
      ),
    ).rejects.toThrow(AppError);

    // Mismatched expectedQty vs receiving line -> rejected
    await expect(
      createDiscrepancy(
        makeActor(),
        {
          receivingId: "rcv-1",
          productId: "prod-1",
          type: "SHORTAGE",
          expectedQty: 20,
          actualQty: 8,
          description: "Expected qty does not match line",
        },
        META,
        makeDiscDb(),
      ),
    ).rejects.toThrow(AppError);

    // Duplicate OPEN discrepancy for same product + type -> rejected
    await expect(
      createDiscrepancy(
        makeActor(),
        {
          receivingId: "rcv-1",
          productId: "prod-1",
          type: "SHORTAGE",
          expectedQty: 10,
          actualQty: 8,
          description: "Duplicate open shortage",
        },
        META,
        makeDiscDb([{ productId: "prod-1", type: "SHORTAGE" }]),
      ),
    ).rejects.toThrow(AppError);

    // Contradictory SHORTAGE + EXCESS on same product -> rejected
    await expect(
      createDiscrepancy(
        makeActor(),
        {
          receivingId: "rcv-1",
          productId: "prod-1",
          type: "EXCESS",
          expectedQty: 10,
          actualQty: 12,
          description: "Contradictory excess while shortage is open",
        },
        META,
        makeDiscDb([{ productId: "prod-1", type: "SHORTAGE" }]),
      ),
    ).rejects.toThrow(AppError);

    // Valid SHORTAGE -> succeeds
    const created = await createDiscrepancy(
      makeActor(),
      {
        receivingId: "rcv-1",
        productId: "prod-1",
        type: "SHORTAGE",
        expectedQty: 10,
        actualQty: 8,
        description: "Missing 2 units from carton",
      },
      META,
      makeDiscDb(),
    );
    expect(created.status).toBe("OPEN");
  });

  it("blocks GRN confirmation when a REJECTED discrepancy still conflicts with receiving quantities", async () => {
    const makeRejectedTx = (
      goodBaseQty: number,
      quarantineBaseQty: number,
      discrepancies: Array<{
        id: string;
        status: string;
        type: string;
        productId: string;
        actualQty: number;
      }>,
    ) => ({
      receiving: {
        findUnique: vi.fn(async () => ({
          id: "rcv-rej",
          code: "RCV-WH01-202612-0004",
          warehouseId: "wh-1",
          inboundDeliveryId: "del-4",
          status: "IN_PROGRESS",
          receivingLocationId: "loc-rcv",
          quarantineLocationId: "loc-qrt",
          warehouse: { id: "wh-1", code: "WH01", timezone: "Asia/Jakarta" },
          inboundDelivery: { id: "del-4", purchaseOrderId: "po-1" },
          items: [
            {
              id: "ri-rej",
              purchaseOrderItemId: "poi-1",
              productId: "prod-1",
              expectedBaseQty: 10,
              goodBaseQty,
              quarantineBaseQty,
            },
          ],
          grn: null,
          discrepancies,
        })),
      },
    });

    // Rejected SHORTAGE while still recording 8 < 10 -> blocked
    const txShortage = makeRejectedTx(8, 0, [
      {
        id: "disc-rej-1",
        status: "REJECTED",
        type: "SHORTAGE",
        productId: "prod-1",
        actualQty: 8,
      },
    ]);
    await expect(
      confirmGrn(
        makeActor(),
        "rcv-rej",
        {},
        META,
        {
          $transaction: vi.fn(async (fn: (tx: typeof txShortage) => Promise<unknown>) =>
            fn(txShortage),
          ),
        } as unknown as PrismaClient,
      ),
    ).rejects.toThrow(AppError);

    // Rejected DAMAGED while still recording quarantineBaseQty=2 -> blocked
    const txDamaged = makeRejectedTx(8, 2, [
      {
        id: "disc-rej-2",
        status: "REJECTED",
        type: "DAMAGED",
        productId: "prod-1",
        actualQty: 2,
      },
    ]);
    await expect(
      confirmGrn(
        makeActor(),
        "rcv-rej",
        {},
        META,
        {
          $transaction: vi.fn(async (fn: (tx: typeof txDamaged) => Promise<unknown>) =>
            fn(txDamaged),
          ),
        } as unknown as PrismaClient,
      ),
    ).rejects.toThrow(AppError);
  });

  it("blocks GRN confirmation when recorded quantity does not exactly match APPROVED discrepancy", async () => {
    const makeApprovedTx = (
      expectedBaseQty: number,
      goodBaseQty: number,
      quarantineBaseQty: number,
      discrepancies: Array<{
        id: string;
        status: string;
        type: string;
        productId: string;
        actualQty: number;
      }>,
    ) => ({
      receiving: {
        findUnique: vi.fn(async () => ({
          id: "rcv-app",
          code: "RCV-WH01-202612-0005",
          warehouseId: "wh-1",
          inboundDeliveryId: "del-5",
          status: "IN_PROGRESS",
          receivingLocationId: "loc-rcv",
          quarantineLocationId: "loc-qrt",
          warehouse: { id: "wh-1", code: "WH01", timezone: "Asia/Jakarta" },
          inboundDelivery: { id: "del-5", purchaseOrderId: "po-1" },
          items: [
            {
              id: "ri-app",
              purchaseOrderItemId: "poi-1",
              productId: "prod-1",
              expectedBaseQty,
              goodBaseQty,
              quarantineBaseQty,
            },
          ],
          grn: null,
          discrepancies,
        })),
      },
    });

    // Expected 1, manager approved EXCESS=10, worker saved 9 -> must be blocked
    const txExcessMismatch = makeApprovedTx(1, 9, 0, [
      {
        id: "disc-app-1",
        status: "APPROVED",
        type: "EXCESS",
        productId: "prod-1",
        actualQty: 10,
      },
    ]);
    await expect(
      confirmGrn(
        makeActor(),
        "rcv-app",
        {},
        META,
        {
          $transaction: vi.fn(
            async (fn: (tx: typeof txExcessMismatch) => Promise<unknown>) =>
              fn(txExcessMismatch),
          ),
        } as unknown as PrismaClient,
      ),
    ).rejects.toThrow(/tidak sesuai dengan jumlah selisih EXCESS yang disetujui manajer/i);

    // Expected 10, manager approved SHORTAGE=6, worker saved 8 -> must be blocked
    const txShortageMismatch = makeApprovedTx(10, 8, 0, [
      {
        id: "disc-app-2",
        status: "APPROVED",
        type: "SHORTAGE",
        productId: "prod-1",
        actualQty: 6,
      },
    ]);
    await expect(
      confirmGrn(
        makeActor(),
        "rcv-app",
        {},
        META,
        {
          $transaction: vi.fn(
            async (fn: (tx: typeof txShortageMismatch) => Promise<unknown>) =>
              fn(txShortageMismatch),
          ),
        } as unknown as PrismaClient,
      ),
    ).rejects.toThrow(/tidak sesuai dengan jumlah selisih SHORTAGE yang disetujui manajer/i);
  });

  it("reverses a confirmed GRN when stock is untouched and blocks when putaway started or actor lacks grn:reverse", async () => {
    const manager = makeActor({
      userId: "user-mgr",
      roles: ["WAREHOUSE_MANAGER"],
      permissions: new Set(["grn:reverse"]),
    });

    // Receiving staff lacks grn:reverse -> 403
    await expect(
      reverseGrn(makeActor(), "rcv-1", { reason: "Salah jumlah terima" }, META),
    ).rejects.toMatchObject({ statusCode: 403 });

    const baseReceiving = {
      id: "rcv-1",
      code: "RCV-WH01-202612-0001",
      warehouseId: "wh-1",
      inboundDeliveryId: "del-1",
      receivingLocationId: "loc-rcv",
      quarantineLocationId: "loc-qrt",
      status: "CONFIRMED",
      grn: { id: "grn-1", code: "GRN-WH01-202612-0001" },
      items: [
        {
          id: "ri-1",
          purchaseOrderItemId: "poi-1",
          productId: "prod-1",
          goodBaseQty: 8,
          quarantineBaseQty: 2,
        },
      ],
      inboundDelivery: {
        id: "del-1",
        status: "COMPLETED",
        purchaseOrder: {
          id: "po-1",
          status: "RECEIVED",
          items: [
            { id: "poi-1", orderedBaseQty: 10, receivedBaseQty: 10 },
          ],
        },
      },
    };

    // Started putaway task -> 400
    const blockedTx = {
      receiving: { findUnique: vi.fn(async () => baseReceiving) },
      putawayTask: { findFirst: vi.fn(async () => ({ id: "put-1" })) },
    };
    await expect(
      reverseGrn(
        manager,
        "rcv-1",
        { reason: "Salah jumlah terima" },
        META,
        {
          $transaction: vi.fn(
            async (fn: (tx: typeof blockedTx) => Promise<unknown>) =>
              fn(blockedTx),
          ),
        } as unknown as PrismaClient,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    // Happy path: posts REVERSAL movements, cancels pending putaway, reverts PO & delivery
    const movements: Array<{ movementType: string; status: string; qtyDelta: number }> = [];
    const poUpdate = vi.fn(async () => ({}));
    const deliveryUpdate = vi.fn(async () => ({}));
    const putawayCancel = vi.fn(async () => ({ count: 1 }));
    const happyTx = {
      receiving: {
        findUnique: vi.fn(async () => baseReceiving),
        update: vi.fn(async () => ({
          id: "rcv-1",
          code: "RCV-WH01-202612-0001",
          status: "CANCELLED",
        })),
      },
      putawayTask: {
        findFirst: vi.fn(async () => null),
        updateMany: putawayCancel,
      },
      location: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
          id: where.id,
          warehouseId: "wh-1",
        })),
      },
      inventoryBalance: {
        upsert: vi.fn(async () => ({ id: "bal-1" })),
        findUnique: vi.fn(async () => ({
          id: "bal-1",
          qtyOnHand: 10,
          qtyReserved: 0,
        })),
        update: vi.fn(async () => ({ id: "bal-1", qtyOnHand: 0, qtyReserved: 0 })),
      },
      inventoryMovement: {
        findUnique: vi.fn(async () => null),
        create: vi.fn(
          async ({
            data,
          }: {
            data: { movementType: string; status: string; qtyDelta: number };
          }) => {
            movements.push({
              movementType: data.movementType,
              status: data.status,
              qtyDelta: data.qtyDelta,
            });
            return { id: "mv-rev", ...data };
          },
        ),
      },
      purchaseOrderItem: { update: vi.fn(async () => ({})) },
      purchaseOrder: { update: poUpdate },
      inboundDelivery: { update: deliveryUpdate },
      auditLog: { create: vi.fn(async () => ({})) },
    };

    const res = await reverseGrn(
      manager,
      "rcv-1",
      { reason: "Salah jumlah terima" },
      META,
      {
        $transaction: vi.fn(
          async (fn: (tx: typeof happyTx) => Promise<unknown>) => fn(happyTx),
        ),
      } as unknown as PrismaClient,
    );

    expect(res.status).toBe("CANCELLED");
    expect(res.poStatus).toBe("APPROVED");
    expect(movements).toEqual([
      { movementType: "REVERSAL", status: "AVAILABLE", qtyDelta: -8 },
      { movementType: "REVERSAL", status: "QUARANTINE", qtyDelta: -2 },
    ]);
    expect(putawayCancel).toHaveBeenCalledTimes(1);
    expect(poUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: "APPROVED" } }),
    );
    expect(deliveryUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: "ARRIVED" } }),
    );
  });

  it("enforces actualProductName on WRONG_ITEM discrepancies and persists it", async () => {
    const baseDb = () => {
      const createMock = vi.fn(
        async ({
          data,
        }: {
          data: { actualProductName: string | null; type: string };
        }) => ({
          id: "disc-wrong-1",
          type: data.type,
          status: "OPEN",
        }),
      );
      const db = {
        receiving: {
          findUnique: vi.fn(async () => ({
            id: "rcv-1",
            code: "RCV-WH01-202612-0001",
            warehouseId: "wh-1",
            status: "IN_PROGRESS",
            items: [{ productId: "prod-1", expectedBaseQty: 10 }],
            discrepancies: [],
          })),
        },
        product: {
          findUnique: vi.fn(async () => ({
            id: "prod-1",
            sku: "SKU-001",
            name: "Bolt M8",
            baseUom: "PCS",
          })),
        },
        $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            discrepancy: { create: createMock },
            auditLog: { create: vi.fn(async () => ({})) },
          }),
        ),
      } as unknown as PrismaClient;
      return { db, createMock };
    };

    // Missing actualProductName
    await expect(
      createDiscrepancy(
        makeActor(),
        {
          receivingId: "rcv-1",
          productId: "prod-1",
          type: "WRONG_ITEM",
          expectedQty: 10,
          actualQty: 10,
          description: "Supplier sent wrong bolts",
        },
        META,
        baseDb().db,
      ),
    ).rejects.toThrow(AppError);

    // Same product as expected
    await expect(
      createDiscrepancy(
        makeActor(),
        {
          receivingId: "rcv-1",
          productId: "prod-1",
          type: "WRONG_ITEM",
          expectedQty: 10,
          actualQty: 10,
          actualProductName: "SKU-001 — Bolt M8",
          description: "Supplier sent wrong bolts",
        },
        META,
        baseDb().db,
      ),
    ).rejects.toThrow(AppError);

    // Valid WRONG_ITEM with distinct actualProductName and actualQty === expectedQty
    const { db, createMock } = baseDb();
    const created = await createDiscrepancy(
      makeActor(),
      {
        receivingId: "rcv-1",
        productId: "prod-1",
        type: "WRONG_ITEM",
        expectedQty: 10,
        actualQty: 10,
        actualProductName: "SKU-002 — Bolt M10",
        description: "Supplier sent M10 bolts instead of M8",
      },
      META,
      db,
    );
    expect(created.id).toBe("disc-wrong-1");
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: "WRONG_ITEM",
          actualProductName: "SKU-002 — Bolt M10",
          expectedQty: 10,
          actualQty: 10,
        }),
      }),
    );
  });

  it("blocks reverseGrn when another active InboundDelivery already exists on the same PO", async () => {
    const manager = makeActor({
      userId: "user-mgr",
      roles: ["WAREHOUSE_MANAGER"],
      permissions: new Set(["grn:reverse"]),
    });

    const txWithActiveDelivery = {
      receiving: {
        findUnique: vi.fn(async () => ({
          id: "rcv-1",
          code: "RCV-WH01-202612-0001",
          warehouseId: "wh-1",
          inboundDeliveryId: "del-1",
          receivingLocationId: "loc-rcv",
          quarantineLocationId: null,
          status: "CONFIRMED",
          grn: { id: "grn-1", code: "GRN-WH01-202612-0001" },
          items: [
            {
              id: "ri-1",
              purchaseOrderItemId: "poi-1",
              productId: "prod-1",
              goodBaseQty: 4,
              quarantineBaseQty: 0,
            },
          ],
          inboundDelivery: {
            id: "del-1",
            status: "COMPLETED",
            purchaseOrder: {
              id: "po-1",
              status: "PARTIALLY_RECEIVED",
              items: [{ id: "poi-1", orderedBaseQty: 10, receivedBaseQty: 4 }],
            },
          },
        })),
      },
      inboundDelivery: {
        findFirst: vi.fn(async () => ({
          id: "del-2",
          code: "INB-WH01-202612-0002",
        })),
      },
    };

    await expect(
      reverseGrn(
        manager,
        "rcv-1",
        { reason: "Salah jumlah terima" },
        META,
        {
          $transaction: vi.fn(
            async (fn: (tx: typeof txWithActiveDelivery) => Promise<unknown>) =>
              fn(txWithActiveDelivery),
          ),
        } as unknown as PrismaClient,
      ),
    ).rejects.toThrow(/kedatangan aktif lain/i);
  });

  it("auto-closes OPEN discrepancies as REJECTED when cancelReceiving cancels a receiving session", async () => {
    const discUpdateMany = vi.fn(async () => ({ count: 2 }));
    const rcvUpdate = vi.fn(async () => ({
      id: "rcv-cancel",
      code: "RCV-WH01-202612-0010",
      status: "CANCELLED",
    }));
    const delUpdate = vi.fn(async () => ({ id: "del-10", status: "ARRIVED" }));
    const auditCreate = vi.fn(async () => ({}));

    const tx = {
      receiving: {
        findUnique: vi.fn(async () => ({
          id: "rcv-cancel",
          code: "RCV-WH01-202612-0010",
          warehouseId: "wh-1",
          inboundDeliveryId: "del-10",
          status: "IN_PROGRESS",
          grn: null,
        })),
        update: rcvUpdate,
      },
      discrepancy: {
        updateMany: discUpdateMany,
      },
      inboundDelivery: {
        update: delUpdate,
      },
      auditLog: { create: auditCreate },
    };

    const result = await cancelReceiving(
      makeActor(),
      "rcv-cancel",
      META,
      {
        $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
      } as unknown as PrismaClient,
    );

    expect(result.status).toBe("CANCELLED");
    expect(discUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { receivingId: "rcv-cancel", status: "OPEN" },
        data: expect.objectContaining({
          status: "REJECTED",
          resolvedById: null,
          resolutionNote: "Sesi penerimaan dibatalkan.",
        }),
      }),
    );
    expect(delUpdate).toHaveBeenCalledWith({
      where: { id: "del-10" },
      data: { status: "ARRIVED" },
    });
  });

  it("rejects DAMAGED discrepancy with actualQty <= 0 while allowing positive damaged qty", async () => {
    const baseDb = {
      receiving: {
        findUnique: vi.fn(async () => ({
          id: "rcv-dmg",
          code: "RCV-WH01-202612-0011",
          warehouseId: "wh-1",
          status: "IN_PROGRESS",
          items: [
            {
              id: "ri-1",
              productId: "prod-1",
              expectedBaseQty: 10,
              goodBaseQty: 8,
              quarantineBaseQty: 2,
            },
          ],
        })),
      },
      product: {
        findUnique: vi.fn(async () => ({
          id: "prod-1",
          sku: "SKU-1",
          name: "Item 1",
        })),
      },
    } as unknown as PrismaClient;

    await expect(
      createDiscrepancy(
        makeActor(),
        {
          receivingId: "rcv-dmg",
          productId: "prod-1",
          type: "DAMAGED",
          expectedQty: 10,
          actualQty: 0,
          description: "Zero damaged should fail",
        },
        META,
        baseDb,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    const created = { id: "disc-dmg-1", type: "DAMAGED", actualQty: 2, status: "OPEN" };
    const okTx = {
      discrepancy: {
        findFirst: vi.fn(async () => null),
        create: vi.fn(async () => created),
      },
      auditLog: { create: vi.fn(async () => ({})) },
    };
    const okDb = {
      ...baseDb,
      $transaction: vi.fn(async (fn: (t: typeof okTx) => Promise<unknown>) => fn(okTx)),
    } as unknown as PrismaClient;

    const res = await createDiscrepancy(
      makeActor(),
      {
        receivingId: "rcv-dmg",
        productId: "prod-1",
        type: "DAMAGED",
        expectedQty: 10,
        actualQty: 2,
        description: "2 units crushed",
      },
      META,
      okDb,
    );
    expect(res).toEqual(created);
  });
});

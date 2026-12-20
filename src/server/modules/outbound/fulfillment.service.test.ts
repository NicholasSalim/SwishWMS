import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { AuthenticatedActor } from "@/server/security/rbac";
import {
  cancelDeliveryOrder,
  completeDeliveryOrderPacking,
  createDeliveryOrder,
  createDeliveryOrderPackage,
  verifyDeliveryOrderChecking,
} from "./delivery-order.service";
import { confirmPickingTask } from "./picking.service";
import {
  createShipment,
  dispatchShipment,
  recordProofOfDelivery,
  verifyShipmentPackage,
} from "./shipment.service";

const META = { ipAddress: "127.0.0.1", userAgent: "vitest" };

function makeActor(
  overrides: Partial<AuthenticatedActor> = {},
): AuthenticatedActor {
  return {
    userId: "user-1",
    employeeCode: "EMP-0001",
    email: "ops@example.com",
    fullName: "Warehouse Ops",
    mustChangePassword: false,
    roles: ["WAREHOUSE_ADMIN"],
    permissions: new Set([
      "so:read",
      "do:manage",
      "picking:execute",
      "checking:verify",
      "packing:execute",
      "dispatch:post",
    ]),
    warehouseIds: new Set(["wh-1"]),
    ...overrides,
  };
}

describe("outbound fulfillment services (Slices 4.2–4.4)", () => {
  it("creates a Delivery Order and Picking Tasks from unallocated active reservations", async () => {
    const createdTasks: unknown[] = [];
    let seqCount = 0;

    const mockTx = {
      salesOrder: {
        findUnique: vi.fn(async () => ({
          id: "so-1",
          code: "SO-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "APPROVED",
          warehouse: {
            id: "wh-1",
            code: "WH01",
            timezone: "Asia/Jakarta",
            isActive: true,
          },
          items: [
            {
              id: "so-item-1",
              productId: "prod-1",
              product: { id: "prod-1", sku: "SKU-1", name: "Item 1", baseUom: "PCS" },
            },
          ],
        })),
      },
      location: {
        findUnique: vi.fn(async () => ({
          id: "loc-stg",
          warehouseId: "wh-1",
          type: "STAGING",
          isActive: true,
        })),
      },
      inventoryReservation: {
        findMany: vi.fn(async () => [
          {
            id: "res-1",
            referenceId: "so-item-1",
            locationId: "loc-bin-1",
            qty: 10,
            status: "ACTIVE",
          },
        ]),
      },
      pickingTask: {
        findMany: vi.fn(async () => []),
        create: vi.fn(async ({ data }: { data: unknown }) => {
          createdTasks.push(data);
          return { id: "pck-1" };
        }),
      },
      documentSequence: {
        upsert: vi.fn(async () => ({ lastNumber: ++seqCount })),
      },
      deliveryOrder: {
        create: vi.fn(async ({ data }: { data: { code: string } }) => ({
          id: "do-1",
          code: data.code,
          status: "OPEN",
          warehouseId: "wh-1",
        })),
      },
      deliveryOrderItem: {
        create: vi.fn(async () => ({ id: "do-item-1" })),
      },
      auditLog: {
        create: vi.fn(async () => ({})),
      },
    };

    const mockDb = {
      $transaction: vi.fn(
        async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx),
      ),
    } as unknown as PrismaClient;

    const result = await createDeliveryOrder(
      makeActor(),
      {
        salesOrderId: "so-1",
        stagingLocationId: "loc-stg",
        items: [{ salesOrderItemId: "so-item-1", requestedBaseQty: 6 }],
      },
      META,
      mockDb,
    );

    expect(result.code).toMatch(/^DO-WH01-\d{6}-0001$/);
    expect(result.pickingTaskCount).toBe(1);
    expect(createdTasks).toHaveLength(1);
  });

  it("rejects Delivery Order creation when requested qty exceeds unallocated reserved stock", async () => {
    const mockTx = {
      salesOrder: {
        findUnique: vi.fn(async () => ({
          id: "so-1",
          warehouseId: "wh-1",
          status: "APPROVED",
          warehouse: { id: "wh-1", code: "WH01", timezone: "Asia/Jakarta", isActive: true },
          items: [
            {
              id: "so-item-1",
              productId: "prod-1",
              product: { id: "prod-1", sku: "SKU-1", name: "Item 1", baseUom: "PCS" },
            },
          ],
        })),
      },
      location: {
        findUnique: vi.fn(async () => ({
          id: "loc-stg",
          warehouseId: "wh-1",
          type: "STAGING",
          isActive: true,
        })),
      },
      inventoryReservation: {
        findMany: vi.fn(async () => [
          { id: "res-1", referenceId: "so-item-1", locationId: "loc-bin-1", qty: 5, status: "ACTIVE" },
        ]),
      },
      pickingTask: {
        findMany: vi.fn(async () => []),
      },
    };

    const mockDb = {
      $transaction: vi.fn(
        async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx),
      ),
    } as unknown as PrismaClient;

    await expect(
      createDeliveryOrder(
        makeActor(),
        {
          salesOrderId: "so-1",
          stagingLocationId: "loc-stg",
          items: [{ salesOrderItemId: "so-item-1", requestedBaseQty: 8 }],
        },
        META,
        mockDb,
      ),
    ).rejects.toThrow(/melebihi stok reservasi/i);
  });

  it("rejects cancelling a Delivery Order that is no longer OPEN", async () => {
    const mockTx = {
      deliveryOrder: {
        findUnique: vi.fn(async () => ({
          id: "do-1",
          warehouseId: "wh-1",
          status: "PICKING",
          items: [{ pickedBaseQty: 2 }],
        })),
      },
    };
    const mockDb = {
      $transaction: vi.fn(
        async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx),
      ),
    } as unknown as PrismaClient;

    await expect(
      cancelDeliveryOrder(makeActor(), "do-1", META, mockDb),
    ).rejects.toThrow(/berstatus OPEN/i);
  });

  it("confirms picking task: validates location/product, consumes reservation, transfers PICK_STAGE to STAGED, and marks DO PICKED", async () => {
    const movements: Array<{ movementType: string; status: string; qtyDelta: number }> = [];
    let reservationFinalStatus = "ACTIVE";
    let doStatusUpdated = "";

    const balances = new Map<string, { id: string; qtyOnHand: number; qtyReserved: number }>([
      ["loc-bin-1:AVAILABLE", { id: "bal-src", qtyOnHand: 20, qtyReserved: 6 }],
      ["loc-stg:STAGED", { id: "bal-stg", qtyOnHand: 0, qtyReserved: 0 }],
    ]);

    const mockTx = {
      pickingTask: {
        findUnique: vi.fn(async () => ({
          id: "pck-1",
          code: "PCK-WH01-202612-0001",
          warehouseId: "wh-1",
          deliveryOrderId: "do-1",
          deliveryOrderItemId: "do-item-1",
          productId: "prod-1",
          fromLocationId: "loc-bin-1",
          toLocationId: "loc-stg",
          reservationId: "res-1",
          requiredBaseQty: 6,
          pickedBaseQty: 0,
          status: "PENDING",
          product: { id: "prod-1", sku: "SKU-1", name: "Item 1", baseUom: "PCS" },
          fromLocation: { id: "loc-bin-1", code: "BIN-A1" },
          deliveryOrderItem: { id: "do-item-1", salesOrderItemId: "so-item-1" },
          deliveryOrder: { id: "do-1", code: "DO-WH01-202612-0001", status: "OPEN" },
        })),
        update: vi.fn(async () => ({
          id: "pck-1",
          code: "PCK-WH01-202612-0001",
          status: "COMPLETED",
          pickedBaseQty: 6,
          requiredBaseQty: 6,
        })),
        count: vi.fn(async () => 0),
      },
      inventoryReservation: {
        findUnique: vi.fn(async () => ({
          id: "res-1",
          warehouseId: "wh-1",
          locationId: "loc-bin-1",
          productId: "prod-1",
          qty: 6,
          status: "ACTIVE",
        })),
        update: vi.fn(async ({ data }: { data: { status?: string } }) => {
          if (data.status) reservationFinalStatus = data.status;
          return { id: "res-1", status: reservationFinalStatus };
        }),
      },
      location: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
          id: where.id,
          warehouseId: "wh-1",
        })),
      },
      inventoryBalance: {
        upsert: vi.fn(async () => ({ id: "bal-x" })),
        findUnique: vi.fn(
          async ({
            where,
          }: {
            where: {
              warehouseId_locationId_productId_status: {
                locationId: string;
                status: string;
              };
            };
          }) => {
            const k = `${where.warehouseId_locationId_productId_status.locationId}:${where.warehouseId_locationId_productId_status.status}`;
            return balances.get(k)!;
          },
        ),
        update: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string };
            data: { qtyOnHand?: number; qtyReserved?: number };
          }) => {
            for (const entry of balances.values()) {
              if (entry.id === where.id) {
                if (data.qtyOnHand !== undefined) entry.qtyOnHand = data.qtyOnHand;
                if (data.qtyReserved !== undefined) entry.qtyReserved = data.qtyReserved;
                return entry;
              }
            }
            return { id: where.id };
          },
        ),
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
            return { id: `mov-${movements.length}`, ...data };
          },
        ),
      },
      deliveryOrderItem: {
        update: vi.fn(async () => ({})),
      },
      salesOrderItem: {
        findUnique: vi.fn(async () => ({ id: "so-item-1", reservedBaseQty: 6 })),
        update: vi.fn(async () => ({})),
      },
      deliveryOrder: {
        update: vi.fn(async ({ data }: { data: { status: string } }) => {
          doStatusUpdated = data.status;
          return { id: "do-1", status: data.status };
        }),
      },
      auditLog: {
        create: vi.fn(async () => ({})),
      },
    };

    const mockDb = {
      $transaction: vi.fn(
        async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx),
      ),
    } as unknown as PrismaClient;

    const result = await confirmPickingTask(
      makeActor(),
      "pck-1",
      {
        pickedQty: 6,
        scannedLocationCode: "BIN-A1",
        scannedProductId: "prod-1",
      },
      META,
      mockDb,
    );

    expect(result.pickingTask.status).toBe("COMPLETED");
    expect(result.deliveryOrderStatus).toBe("PICKED");
    expect(doStatusUpdated).toBe("PICKED");
    expect(reservationFinalStatus).toBe("FULFILLED");
    expect(movements).toEqual([
      { movementType: "PICK_STAGE", status: "AVAILABLE", qtyDelta: -6 },
      { movementType: "PICK_STAGE", status: "STAGED", qtyDelta: 6 },
    ]);
  });

  it("rejects picking when scanned source location does not match the task bin", async () => {
    const mockTx = {
      pickingTask: {
        findUnique: vi.fn(async () => ({
          id: "pck-1",
          warehouseId: "wh-1",
          status: "PENDING",
          productId: "prod-1",
          requiredBaseQty: 6,
          pickedBaseQty: 0,
          product: { id: "prod-1", sku: "SKU-1", name: "Item 1", baseUom: "PCS" },
          fromLocation: { id: "loc-bin-1", code: "BIN-A1" },
          deliveryOrderItem: { id: "do-item-1", salesOrderItemId: "so-item-1" },
          deliveryOrder: { id: "do-1", code: "DO-1", status: "OPEN" },
        })),
      },
    };
    const mockDb = {
      $transaction: vi.fn(
        async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx),
      ),
    } as unknown as PrismaClient;

    await expect(
      confirmPickingTask(
        makeActor(),
        "pck-1",
        {
          pickedQty: 6,
          scannedLocationCode: "BIN-Z9",
          scannedProductId: "prod-1",
        },
        META,
        mockDb,
      ),
    ).rejects.toThrow(/tidak sesuai dengan lokasi sumber/i);
  });

  it("blocks packing items that have not been verified in Checking", async () => {
    const mockTx = {
      deliveryOrder: {
        findUnique: vi.fn(async () => ({
          id: "do-1",
          warehouseId: "wh-1",
          status: "CHECKING",
          warehouse: { id: "wh-1", code: "WH01", timezone: "Asia/Jakarta" },
          items: [
            {
              id: "do-item-1",
              productId: "prod-1",
              checkedBaseQty: 2,
              packedBaseQty: 0,
              product: { sku: "SKU-1", baseUom: "PCS" },
            },
          ],
        })),
      },
    };
    const mockDb = {
      $transaction: vi.fn(
        async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx),
      ),
    } as unknown as PrismaClient;

    await expect(
      createDeliveryOrderPackage(
        makeActor(),
        "do-1",
        {
          weightKg: 2.5,
          items: [{ deliveryOrderItemId: "do-item-1", qtyBase: 5 }],
        },
        META,
        mockDb,
      ),
    ).rejects.toThrow(/melebihi jumlah terverifikasi/i);
  });

  it("completes checking and packing cleanly when all picked quantities are verified and packed", async () => {
    const mockTx = {
      deliveryOrder: {
        findUnique: vi.fn(async () => ({
          id: "do-1",
          code: "DO-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "CHECKING",
          items: [
            {
              id: "do-item-1",
              pickedBaseQty: 6,
              checkedBaseQty: 6,
              packedBaseQty: 6,
              product: { sku: "SKU-1", baseUom: "PCS" },
            },
          ],
          _count: { packages: 1 },
        })),
        update: vi.fn(async ({ data }: { data: { status: string } }) => ({
          id: "do-1",
          code: "DO-WH01-202612-0001",
          status: data.status,
          packedAt: new Date(),
          checkedAt: new Date(),
        })),
      },
      deliveryOrderItem: {
        update: vi.fn(async () => ({})),
      },
      auditLog: {
        create: vi.fn(async () => ({})),
      },
    };

    const mockDb = {
      $transaction: vi.fn(
        async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx),
      ),
    } as unknown as PrismaClient;

    const checked = await verifyDeliveryOrderChecking(
      makeActor(),
      "do-1",
      { items: [{ deliveryOrderItemId: "do-item-1", checkedBaseQty: 6 }] },
      META,
      mockDb,
    );
    expect(checked.status).toBe("CHECKING");

    const packed = await completeDeliveryOrderPacking(
      makeActor(),
      "do-1",
      META,
      mockDb,
    );
    expect(packed.status).toBe("PACKED");
  });

  it("creates a Shipment + Surat Jalan, rejects dispatch with unverified packages, then dispatches (deducting STAGED stock) and records POD", async () => {
    let seq = 0;
    const movements: Array<{ movementType: string; status: string; qtyDelta: number }> = [];
    let soFinalStatus = "";

    // 1. Create shipment
    const createTx = {
      deliveryOrder: {
        findUnique: vi.fn(async () => ({
          id: "do-1",
          warehouseId: "wh-1",
          status: "PACKED",
          warehouse: { id: "wh-1", code: "WH01", timezone: "Asia/Jakarta" },
          shipment: null,
        })),
      },
      documentSequence: {
        upsert: vi.fn(async () => ({ lastNumber: ++seq })),
      },
      shipment: {
        create: vi.fn(
          async ({ data }: { data: { code: string; suratJalanCode: string } }) => ({
            id: "shp-1",
            code: data.code,
            suratJalanCode: data.suratJalanCode,
            status: "STAGED",
            warehouseId: "wh-1",
          }),
        ),
      },
      auditLog: { create: vi.fn(async () => ({})) },
    };

    const created = await createShipment(
      makeActor(),
      { deliveryOrderId: "do-1", carrierName: "Armada Internal" },
      META,
      {
        $transaction: vi.fn(async (fn: (tx: typeof createTx) => Promise<unknown>) =>
          fn(createTx),
        ),
      } as unknown as PrismaClient,
    );
    expect(created.code).toMatch(/^SHP-WH01-\d{6}-0001$/);
    expect(created.suratJalanCode).toMatch(/^SJ-WH01-\d{6}-0002$/);

    // 2. Reject dispatch when package is unverified
    const unverifiedTx = {
      shipment: {
        findUnique: vi.fn(async () => ({
          id: "shp-1",
          warehouseId: "wh-1",
          status: "STAGED",
          deliveryOrder: {
            items: [],
            packages: [{ id: "pkg-1", code: "PKG-1", verifiedAt: null }],
          },
        })),
      },
    };
    await expect(
      dispatchShipment(
        makeActor(),
        "shp-1",
        META,
        {
          $transaction: vi.fn(
            async (fn: (tx: typeof unverifiedTx) => Promise<unknown>) =>
              fn(unverifiedTx),
          ),
        } as unknown as PrismaClient,
      ),
    ).rejects.toThrow(/belum diverifikasi/i);

    // 3. Verify package
    const verifyTx = {
      shipment: {
        findUnique: vi.fn(async () => ({
          id: "shp-1",
          warehouseId: "wh-1",
          status: "STAGED",
          deliveryOrder: {
            packages: [{ id: "pkg-1", code: "PKG-WH01-202612-0001", verifiedAt: null }],
          },
        })),
      },
      package: {
        update: vi.fn(async () => ({
          id: "pkg-1",
          code: "PKG-WH01-202612-0001",
          verifiedAt: new Date(),
        })),
      },
      auditLog: { create: vi.fn(async () => ({})) },
    };
    const verified = await verifyShipmentPackage(
      makeActor(),
      "shp-1",
      { packageCode: "PKG-WH01-202612-0001" },
      META,
      {
        $transaction: vi.fn(async (fn: (tx: typeof verifyTx) => Promise<unknown>) =>
          fn(verifyTx),
        ),
      } as unknown as PrismaClient,
    );
    expect(verified.alreadyVerified).toBe(false);

    // 4. Dispatch shipment (deducts STAGED stock & marks SO FULFILLED)
    const dispatchTx = {
      shipment: {
        findUnique: vi.fn(async () => ({
          id: "shp-1",
          code: "SHP-WH01-202612-0001",
          suratJalanCode: "SJ-WH01-202612-0002",
          warehouseId: "wh-1",
          deliveryOrderId: "do-1",
          status: "STAGED",
          deliveryOrder: {
            id: "do-1",
            salesOrderId: "so-1",
            stagingLocationId: "loc-stg",
            items: [
              {
                id: "do-item-1",
                salesOrderItemId: "so-item-1",
                productId: "prod-1",
                packedBaseQty: 6,
              },
            ],
            packages: [{ id: "pkg-1", code: "PKG-1", verifiedAt: new Date() }],
          },
        })),
        update: vi.fn(async () => ({
          id: "shp-1",
          code: "SHP-WH01-202612-0001",
          suratJalanCode: "SJ-WH01-202612-0002",
          status: "DISPATCHED",
          dispatchedAt: new Date(),
        })),
      },
      location: {
        findUnique: vi.fn(async () => ({ id: "loc-stg", warehouseId: "wh-1" })),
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
            return { id: "mov-disp", ...data };
          },
        ),
      },
      inventoryBalance: {
        upsert: vi.fn(async () => ({ id: "bal-stg" })),
        findUnique: vi.fn(async () => ({
          id: "bal-stg",
          qtyOnHand: 6,
          qtyReserved: 0,
        })),
        update: vi.fn(async () => ({ id: "bal-stg", qtyOnHand: 0, qtyReserved: 0 })),
      },
      deliveryOrderItem: { update: vi.fn(async () => ({})) },
      salesOrderItem: {
        update: vi.fn(async () => ({})),
        findMany: vi.fn(async () => [{ orderedBaseQty: 6, dispatchedBaseQty: 6 }]),
      },
      deliveryOrder: { update: vi.fn(async () => ({})) },
      salesOrder: {
        update: vi.fn(async ({ data }: { data: { status: string } }) => {
          soFinalStatus = data.status;
          return { id: "so-1", status: data.status };
        }),
      },
      auditLog: { create: vi.fn(async () => ({})) },
    };

    const dispatched = await dispatchShipment(
      makeActor(),
      "shp-1",
      META,
      {
        $transaction: vi.fn(
          async (fn: (tx: typeof dispatchTx) => Promise<unknown>) =>
            fn(dispatchTx),
        ),
      } as unknown as PrismaClient,
    );

    expect(dispatched.shipment.status).toBe("DISPATCHED");
    expect(dispatched.salesOrderStatus).toBe("FULFILLED");
    expect(soFinalStatus).toBe("FULFILLED");
    expect(movements).toEqual([
      { movementType: "OUTBOUND_DISPATCH", status: "STAGED", qtyDelta: -6 },
    ]);

    // 5. Record POD
    const podTx = {
      shipment: {
        findUnique: vi.fn(async () => ({
          id: "shp-1",
          warehouseId: "wh-1",
          deliveryOrderId: "do-1",
          status: "DISPATCHED",
          pod: null,
        })),
        update: vi.fn(async () => ({ id: "shp-1", status: "DELIVERED" })),
      },
      proofOfDelivery: {
        create: vi.fn(async ({ data }: { data: { status: string; recipientName: string } }) => ({
          id: "pod-1",
          ...data,
        })),
      },
      deliveryOrder: { update: vi.fn(async () => ({})) },
      auditLog: { create: vi.fn(async () => ({})) },
    };

    const pod = await recordProofOfDelivery(
      makeActor(),
      "shp-1",
      {
        status: "DELIVERED",
        recipientName: "Budi Santoso",
        receivedAt: new Date().toISOString(),
      },
      META,
      {
        $transaction: vi.fn(async (fn: (tx: typeof podTx) => Promise<unknown>) =>
          fn(podTx),
        ),
      } as unknown as PrismaClient,
    );
    expect(pod.status).toBe("DELIVERED");
    expect(pod.recipientName).toBe("Budi Santoso");
  });

  it("locks delivery_orders before picking_tasks in confirmPickingTask to prevent deadlock with cancelDeliveryOrder", async () => {
    const rawSqlOrder: string[] = [];

    const mockTx = {
      $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
        rawSqlOrder.push(strings.join(" "));
        return [{ id: "row-1" }];
      }),
      pickingTask: {
        findUnique: vi.fn(async () => ({
          id: "pt-1",
          code: "PCK-WH01-202612-0001",
          warehouseId: "wh-1",
          deliveryOrderId: "do-1",
          deliveryOrderItemId: "doi-1",
          reservationId: "res-1",
          productId: "prod-1",
          fromLocationId: "loc-a1",
          toLocationId: "loc-stg",
          fromLocation: { id: "loc-a1", code: "BIN-A1" },
          toLocation: { id: "loc-stg", code: "STG-01" },
          requiredBaseQty: 5,
          pickedBaseQty: 0,
          status: "PENDING",
          deliveryOrder: {
            id: "do-1",
            code: "DO-WH01-202612-0001",
            status: "PICKING",
          },
          deliveryOrderItem: {
            id: "doi-1",
            salesOrderItemId: "soi-1",
          },
          product: { id: "prod-1", sku: "SKU-1", baseUom: "PCS" },
        })),
        update: vi.fn(async () => ({
          id: "pt-1",
          code: "PCK-WH01-202612-0001",
          status: "COMPLETED",
          pickedBaseQty: 5,
        })),
        count: vi.fn(async () => 0),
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
          qtyReserved: 5,
        })),
        update: vi.fn(async () => ({ id: "bal-1" })),
      },
      inventoryMovement: {
        findUnique: vi.fn(async () => null),
        create: vi.fn(async () => ({ id: "mov-1" })),
      },
      inventoryReservation: {
        findUnique: vi.fn(async () => ({
          id: "res-1",
          warehouseId: "wh-1",
          locationId: "loc-a1",
          productId: "prod-1",
          qty: 5,
          status: "ACTIVE",
        })),
        update: vi.fn(async () => ({ id: "res-1", status: "FULFILLED" })),
      },
      salesOrderItem: {
        findUnique: vi.fn(async () => ({
          id: "soi-1",
          reservedBaseQty: 5,
        })),
        update: vi.fn(async () => ({ id: "soi-1", reservedBaseQty: 0 })),
      },
      deliveryOrderItem: {
        update: vi.fn(async () => ({ id: "doi-1", pickedBaseQty: 5 })),
      },
      deliveryOrder: {
        update: vi.fn(async () => ({ id: "do-1", status: "PICKED" })),
      },
      auditLog: {
        create: vi.fn(async () => ({})),
      },
    };

    const res = await confirmPickingTask(
      makeActor(),
      "pt-1",
      {
        pickedQty: 5,
        scannedLocationCode: "BIN-A1",
        scannedProductId: "prod-1",
      },
      META,
      {
        $transaction: vi.fn(
          async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx),
        ),
      } as unknown as PrismaClient,
    );

    expect(res.pickingTask.status).toBe("COMPLETED");
    const doLockIdx = rawSqlOrder.findIndex((sql) =>
      sql.includes('"delivery_orders"'),
    );
    const ptLockIdx = rawSqlOrder.findIndex((sql) =>
      sql.includes('"picking_tasks"'),
    );
    expect(doLockIdx).toBeGreaterThanOrEqual(0);
    expect(ptLockIdx).toBeGreaterThan(doLockIdx);
  });
});

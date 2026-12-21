import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { AuthenticatedActor } from "@/server/security/rbac";
import {
  approveAndPostAdjustment,
  createAdjustment,
  getAdjustmentById,
} from "./adjustment.service";
import { createAdjustmentSchema } from "./inventory-control.schema";
import {
  approveStockCount,
  getStockCountById,
} from "./stock-count.service";
import {
  cancelTransfer,
  confirmTransfer,
  createTransfer,
} from "./transfer.service";
import {
  cancelReturn,
  completeReturn,
  createReturn,
  inspectReturn,
} from "./return.service";

const META = { ipAddress: "127.0.0.1", userAgent: "vitest" };

function makeActor(
  overrides: Partial<AuthenticatedActor> = {},
): AuthenticatedActor {
  return {
    userId: "user-controller",
    employeeCode: "EMP-0005",
    email: "controller@example.com",
    fullName: "Inventory Controller",
    mustChangePassword: false,
    roles: ["INVENTORY_CONTROLLER"],
    permissions: new Set([
      "inventory:read",
      "inventory.adjustment:create",
      "inventory.adjustment:approve",
      "stock_count:execute",
      "stock_count:approve",
      "transfer:execute",
      "return:manage",
    ]),
    warehouseIds: new Set(["wh-1"]),
    ...overrides,
  };
}

describe("Phase 5 inventory control services", () => {
  it("enforces separation of duties: requester and stock count performer cannot approve adjustment", async () => {
    const mockTx = {
      inventoryAdjustment: {
        findUnique: vi.fn(async () => ({
          id: "adj-1",
          code: "ADJ-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "PENDING_APPROVAL",
          reason: "Selisih",
          requestedById: "user-controller",
          items: [],
          stockCount: null,
        })),
      },
    };

    const mockDb = {
      $transaction: vi.fn(
        async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx),
      ),
    } as unknown as PrismaClient;

    await expect(
      approveAndPostAdjustment(
        makeActor({ userId: "user-controller" }),
        "adj-1",
        META,
        mockDb,
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 });
  });

  it("posts compensating ADJUSTMENT_OUT ledger movement when manager approves adjustment", async () => {
    const movements: Array<{ movementType: string; qtyDelta: number }> = [];

    const mockTx = {
      inventoryAdjustment: {
        findUnique: vi.fn(async () => ({
          id: "adj-1",
          code: "ADJ-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "PENDING_APPROVAL",
          reason: "Rusak",
          requestedById: "user-controller",
          stockCount: null,
          items: [
            {
              id: "ai-1",
              locationId: "loc-1",
              productId: "prod-1",
              stockStatus: "AVAILABLE",
              qtyDelta: -3,
            },
          ],
        })),
        update: vi.fn(async () => ({
          id: "adj-1",
          code: "ADJ-WH01-202612-0001",
          status: "POSTED",
          approvedAt: new Date(),
          postedAt: new Date(),
        })),
      },
      location: {
        findUnique: vi.fn(async () => ({ id: "loc-1", warehouseId: "wh-1" })),
      },
      inventoryMovement: {
        findUnique: vi.fn(async () => null),
        create: vi.fn(
          async ({ data }: { data: { movementType: string; qtyDelta: number } }) => {
            movements.push({
              movementType: data.movementType,
              qtyDelta: data.qtyDelta,
            });
            return { id: "mov-1", ...data };
          },
        ),
      },
      inventoryBalance: {
        upsert: vi.fn(async () => ({ id: "bal-1" })),
        findUnique: vi.fn(async () => ({
          id: "bal-1",
          qtyOnHand: 10,
          qtyReserved: 0,
        })),
        update: vi.fn(async () => ({ id: "bal-1", qtyOnHand: 7, qtyReserved: 0 })),
      },
      auditLog: { create: vi.fn(async () => ({})) },
    };

    const result = await approveAndPostAdjustment(
      makeActor({ userId: "user-manager" }),
      "adj-1",
      META,
      {
        $transaction: vi.fn(
          async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx),
        ),
      } as unknown as PrismaClient,
    );

    expect(result.status).toBe("POSTED");
    expect(movements).toEqual([{ movementType: "ADJUSTMENT_OUT", qtyDelta: -3 }]);
  });

  it("rejects creating an adjustment with zero delta", async () => {
    const mockDb = {
      warehouse: {
        findUnique: vi.fn(async () => ({
          id: "wh-1",
          code: "WH01",
          timezone: "Asia/Jakarta",
          isActive: true,
        })),
      },
      product: {
        findMany: vi.fn(async () => [
          { id: "prod-1", sku: "SKU-1", baseUom: "PCS", isActive: true },
        ]),
      },
      location: {
        findMany: vi.fn(async () => [{ id: "loc-1", code: "BIN-A1", isActive: true }]),
      },
      inventoryBalance: {
        findMany: vi.fn(async () => [
          { locationId: "loc-1", productId: "prod-1", status: "AVAILABLE", qtyOnHand: 10 },
        ]),
      },
    } as unknown as PrismaClient;

    await expect(
      createAdjustment(
        makeActor(),
        {
          warehouseId: "wh-1",
          reason: "Cek ulang",
          submitImmediately: true,
          items: [
            {
              locationId: "loc-1",
              productId: "prod-1",
              stockStatus: "AVAILABLE",
              actualQty: 10,
            },
          ],
        },
        META,
        mockDb,
      ),
    ).rejects.toThrow(/tidak ada selisih/i);
  });

  it("hides system expectedQty on blind Stock Counts while IN_PROGRESS for counters", async () => {
    const mockDb = {
      stockCount: {
        findUnique: vi.fn(async () => ({
          id: "sc-1",
          code: "OPN-WH01-202612-0001",
          warehouseId: "wh-1",
          type: "CYCLE_COUNT",
          isBlind: true,
          status: "IN_PROGRESS",
          notes: null,
          warehouse: { id: "wh-1", code: "WH01", name: "Gudang Utama" },
          createdBy: { id: "u1", employeeCode: "EMP-1", fullName: "Counter" },
          countedBy: null,
          approvedBy: null,
          submittedAt: null,
          completedAt: null,
          createdAt: new Date(),
          adjustments: [],
          items: [
            {
              id: "sci-1",
              location: { id: "loc-1", code: "BIN-A1", name: "Bin A1", type: "STORAGE" },
              product: { id: "p1", sku: "SKU-1", name: "Item 1", baseUom: "PCS" },
              stockStatus: "AVAILABLE",
              expectedQty: 25,
              countedQty: null,
              recountQty: null,
              varianceQty: null,
              needsRecount: false,
              investigationNote: null,
            },
          ],
        })),
      },
    } as unknown as PrismaClient;

    const counterActor = makeActor({
      permissions: new Set(["inventory:read", "stock_count:execute"]),
    });

    const result = await getStockCountById(counterActor, "sc-1", mockDb);
    expect(result.hideSystemQty).toBe(true);
    expect(result.items[0]?.expectedQty).toBeNull();
  });

  it("generates a PENDING_APPROVAL adjustment when approving a Stock Count with variances", async () => {
    let createdAdjReason = "";

    const mockTx = {
      stockCount: {
        findUnique: vi.fn(async () => ({
          id: "sc-1",
          code: "OPN-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "PENDING_REVIEW",
          createdById: "user-controller",
          countedById: "user-controller",
          warehouse: { id: "wh-1", code: "WH01", timezone: "Asia/Jakarta" },
          items: [
            {
              id: "sci-1",
              locationId: "loc-1",
              productId: "prod-1",
              stockStatus: "AVAILABLE",
              expectedQty: 10,
              countedQty: 8,
              recountQty: null,
              needsRecount: false,
              investigationNote: "Hilang 2",
            },
          ],
        })),
        update: vi.fn(async () => ({
          id: "sc-1",
          code: "OPN-WH01-202612-0001",
          status: "COMPLETED",
          completedAt: new Date(),
        })),
      },
      documentSequence: { upsert: vi.fn(async () => ({ lastNumber: 1 })) },
      inventoryAdjustment: {
        create: vi.fn(async ({ data }: { data: { code: string; reason: string } }) => {
          createdAdjReason = data.reason;
          return { id: "adj-99", code: data.code };
        }),
      },
      auditLog: { create: vi.fn(async () => ({})) },
    };

    const res = await approveStockCount(
      makeActor({ userId: "user-manager" }),
      "sc-1",
      META,
      {
        $transaction: vi.fn(
          async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx),
        ),
      } as unknown as PrismaClient,
    );

    expect(res.stockCount.status).toBe("COMPLETED");
    expect(res.generatedAdjustment?.code).toMatch(/^ADJ-WH01-\d{6}-0001$/);
    expect(createdAdjReason).toContain("OPN-WH01-202612-0001");
  });

  it("confirms internal bin transfer with paired TRANSFER ledger movements", async () => {
    const movements: Array<{ movementType: string; status: string; qtyDelta: number }> = [];
    const balances = new Map([
      ["loc-1:AVAILABLE", { id: "b1", qtyOnHand: 10, qtyReserved: 0 }],
      ["loc-2:AVAILABLE", { id: "b2", qtyOnHand: 0, qtyReserved: 0 }],
    ]);

    const mockTx = {
      internalTransfer: {
        findUnique: vi.fn(async () => ({
          id: "trf-1",
          code: "TRF-WH01-202612-0001",
          fromWarehouseId: "wh-1",
          status: "DRAFT",
          notes: "Relokasi",
          items: [
            {
              id: "ti-1",
              productId: "prod-1",
              fromLocationId: "loc-1",
              toLocationId: "loc-2",
              fromStatus: "AVAILABLE",
              toStatus: "AVAILABLE",
              qtyBase: 4,
            },
          ],
        })),
        update: vi.fn(async () => ({
          id: "trf-1",
          code: "TRF-WH01-202612-0001",
          status: "COMPLETED",
          completedAt: new Date(),
        })),
      },
      location: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
          id: where.id,
          warehouseId: "wh-1",
        })),
      },
      inventoryBalance: {
        upsert: vi.fn(async () => ({ id: "bx" })),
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
          }) =>
            balances.get(
              `${where.warehouseId_locationId_productId_status.locationId}:${where.warehouseId_locationId_productId_status.status}`,
            )!,
        ),
        update: vi.fn(async ({ where, data }: { where: { id: string }; data: { qtyOnHand: number } }) => {
          for (const b of balances.values()) {
            if (b.id === where.id) {
              b.qtyOnHand = data.qtyOnHand;
              return b;
            }
          }
          return { id: where.id };
        }),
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
            return { id: `m-${movements.length}`, ...data };
          },
        ),
      },
      auditLog: { create: vi.fn(async () => ({})) },
    };

    const res = await confirmTransfer(
      makeActor(),
      "trf-1",
      META,
      {
        $transaction: vi.fn(
          async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx),
        ),
      } as unknown as PrismaClient,
    );

    expect(res.status).toBe("COMPLETED");
    expect(movements).toEqual([
      { movementType: "TRANSFER", status: "AVAILABLE", qtyDelta: -4 },
      { movementType: "TRANSFER", status: "AVAILABLE", qtyDelta: 4 },
    ]);
  });

  it("requires Return inspection before completion and posts RETURN_RECEIPT only for restock/quarantine/damaged", async () => {
    // 1. Completing before inspection fails
    const regTx = {
      returnOrder: {
        findUnique: vi.fn(async () => ({
          id: "ret-1",
          warehouseId: "wh-1",
          status: "REGISTERED",
          items: [{ id: "ri-1", disposition: null }],
        })),
      },
    };
    await expect(
      completeReturn(
        makeActor(),
        "ret-1",
        META,
        {
          $transaction: vi.fn(async (fn: (tx: typeof regTx) => Promise<unknown>) =>
            fn(regTx),
          ),
        } as unknown as PrismaClient,
      ),
    ).rejects.toThrow(/tahap inspeksi/i);

    // 2. Inspect then complete with RESTOCK_AVAILABLE + DISPOSAL
    const movements: Array<{ movementType: string; status: string; qtyDelta: number }> = [];

    const inspectTx = {
      returnOrder: {
        findUnique: vi.fn(async () => ({
          id: "ret-1",
          code: "RET-WH01-202612-0001",
          type: "CUSTOMER_RETURN",
          warehouseId: "wh-1",
          receivingLocationId: "loc-rcv",
          status: "REGISTERED",
          items: [{ id: "ri-1" }, { id: "ri-2" }],
        })),
        update: vi.fn(async () => ({
          id: "ret-1",
          code: "RET-WH01-202612-0001",
          status: "INSPECTED",
          inspectedAt: new Date(),
        })),
      },
      location: {
        findMany: vi.fn(async () => [{ id: "loc-stg-1" }]),
      },
      returnOrderItem: { update: vi.fn(async () => ({})) },
      auditLog: { create: vi.fn(async () => ({})) },
    };

    const inspected = await inspectReturn(
      makeActor(),
      "ret-1",
      {
        items: [
          {
            itemId: "ri-1",
            disposition: "RESTOCK_AVAILABLE",
            targetLocationId: "loc-stg-1",
          },
          { itemId: "ri-2", disposition: "DISPOSAL" },
        ],
      },
      META,
      {
        $transaction: vi.fn(
          async (fn: (tx: typeof inspectTx) => Promise<unknown>) => fn(inspectTx),
        ),
      } as unknown as PrismaClient,
    );
    expect(inspected.status).toBe("INSPECTED");

    const completeTx = {
      returnOrder: {
        findUnique: vi.fn(async () => ({
          id: "ret-1",
          code: "RET-WH01-202612-0001",
          type: "CUSTOMER_RETURN",
          warehouseId: "wh-1",
          receivingLocationId: "loc-rcv",
          status: "INSPECTED",
          items: [
            {
              id: "ri-1",
              productId: "prod-1",
              returnedBaseQty: 3,
              disposition: "RESTOCK_AVAILABLE",
              targetLocationId: "loc-stg-1",
            },
            {
              id: "ri-2",
              productId: "prod-2",
              returnedBaseQty: 1,
              disposition: "DISPOSAL",
              targetLocationId: null,
            },
          ],
        })),
        update: vi.fn(async () => ({
          id: "ret-1",
          code: "RET-WH01-202612-0001",
          status: "COMPLETED",
          completedAt: new Date(),
        })),
      },
      location: {
        findUnique: vi.fn(async () => ({ id: "loc-stg-1", warehouseId: "wh-1" })),
      },
      inventoryBalance: {
        upsert: vi.fn(async () => ({ id: "b1" })),
        findUnique: vi.fn(async () => ({ id: "b1", qtyOnHand: 0, qtyReserved: 0 })),
        update: vi.fn(async () => ({ id: "b1", qtyOnHand: 3, qtyReserved: 0 })),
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
            return { id: "m-ret", ...data };
          },
        ),
      },
      auditLog: { create: vi.fn(async () => ({})) },
    };

    const managerActor = makeActor({
      userId: "mgr-ret-1",
      permissions: new Set(["return:approve"]),
    });

    await expect(
      completeReturn(
        makeActor(),
        "ret-1",
        META,
        {
          $transaction: vi.fn(
            async (fn: (tx: typeof completeTx) => Promise<unknown>) =>
              fn(completeTx),
          ),
        } as unknown as PrismaClient,
      ),
    ).rejects.toMatchObject({ statusCode: 403 });

    const completed = await completeReturn(
      managerActor,
      "ret-1",
      META,
      {
        $transaction: vi.fn(
          async (fn: (tx: typeof completeTx) => Promise<unknown>) =>
            fn(completeTx),
        ),
      } as unknown as PrismaClient,
    );

    expect(completed.status).toBe("COMPLETED");
    // Only RESTOCK_AVAILABLE is posted into warehouse stock; DISPOSAL is not
    expect(movements).toEqual([
      { movementType: "RETURN_RECEIPT", status: "AVAILABLE", qtyDelta: 3 },
    ]);
  });

  it("blocks restock dispositions on SUPPLIER_RETURN and deducts stock on completion", async () => {
    const inspectTx = {
      returnOrder: {
        findUnique: vi.fn(async () => ({
          id: "ret-sup-1",
          code: "RET-WH01-202612-0002",
          type: "SUPPLIER_RETURN",
          warehouseId: "wh-1",
          receivingLocationId: "loc-rcv",
          status: "REGISTERED",
          items: [{ id: "ri-sup-1" }],
        })),
      },
      location: { findMany: vi.fn(async () => []) },
      returnOrderItem: { update: vi.fn(async () => ({})) },
      auditLog: { create: vi.fn(async () => ({})) },
    };

    await expect(
      inspectReturn(
        makeActor(),
        "ret-sup-1",
        {
          items: [{ itemId: "ri-sup-1", disposition: "RESTOCK_AVAILABLE" }],
        },
        META,
        {
          $transaction: vi.fn(
            async (fn: (tx: typeof inspectTx) => Promise<unknown>) =>
              fn(inspectTx),
          ),
        } as unknown as PrismaClient,
      ),
    ).rejects.toThrow(/SUPPLIER_RETURN atau DISPOSAL/i);

    const movements: Array<{
      movementType: string;
      status: string;
      qtyDelta: number;
    }> = [];
    const completeTx = {
      returnOrder: {
        findUnique: vi.fn(async () => ({
          id: "ret-sup-1",
          code: "RET-WH01-202612-0002",
          type: "SUPPLIER_RETURN",
          warehouseId: "wh-1",
          receivingLocationId: "loc-rcv",
          status: "INSPECTED",
          items: [
            {
              id: "ri-sup-1",
              productId: "prod-1",
              returnedBaseQty: 4,
              disposition: "SUPPLIER_RETURN",
              targetLocationId: null,
            },
          ],
        })),
        update: vi.fn(async () => ({
          id: "ret-sup-1",
          code: "RET-WH01-202612-0002",
          status: "COMPLETED",
          completedAt: new Date(),
        })),
      },
      location: {
        findUnique: vi.fn(async () => ({ id: "loc-stg-1", warehouseId: "wh-1" })),
      },
      inventoryBalance: {
        findMany: vi.fn(async () => [
          {
            id: "b1",
            productId: "prod-1",
            locationId: "loc-stg-1",
            status: "AVAILABLE",
            qtyOnHand: 10,
            qtyReserved: 2,
          },
        ]),
        upsert: vi.fn(async () => ({ id: "b1" })),
        findUnique: vi.fn(async () => ({
          id: "b1",
          qtyOnHand: 10,
          qtyReserved: 2,
        })),
        update: vi.fn(async () => ({
          id: "b1",
          qtyOnHand: 6,
          qtyReserved: 2,
        })),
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
            return { id: "m-sup-out", ...data };
          },
        ),
      },
      auditLog: { create: vi.fn(async () => ({})) },
    };

    const managerActor = makeActor({
      userId: "mgr-ret-2",
      permissions: new Set(["return:approve"]),
    });

    const completed = await completeReturn(
      managerActor,
      "ret-sup-1",
      META,
      {
        $transaction: vi.fn(
          async (fn: (tx: typeof completeTx) => Promise<unknown>) =>
            fn(completeTx),
        ),
      } as unknown as PrismaClient,
    );

    expect(completed.status).toBe("COMPLETED");
    expect(movements).toEqual([
      { movementType: "ADJUSTMENT_OUT", status: "AVAILABLE", qtyDelta: -4 },
    ]);
  });

  it("rejects creating a transfer when source location lacks sufficient transferable stock", async () => {
    const mockDb = {
      warehouse: {
        findUnique: vi.fn(async () => ({
          id: "wh-1",
          code: "WH01",
          timezone: "Asia/Jakarta",
          isActive: true,
        })),
      },
      product: {
        findMany: vi.fn(async () => [
          { id: "prod-1", sku: "SKU-1", baseUom: "PCS", isActive: true },
        ]),
      },
      location: {
        findMany: vi.fn(async () => [
          { id: "loc-1", code: "BIN-A1" },
          { id: "loc-2", code: "BIN-A2" },
        ]),
      },
      inventoryBalance: {
        findMany: vi.fn(async () => [
          {
            locationId: "loc-1",
            productId: "prod-1",
            status: "AVAILABLE",
            qtyOnHand: 5,
            qtyReserved: 3, // only 2 transferable
          },
        ]),
      },
    } as unknown as PrismaClient;

    await expect(
      createTransfer(
        makeActor(),
        {
          warehouseId: "wh-1",
          items: [
            {
              productId: "prod-1",
              fromLocationId: "loc-1",
              toLocationId: "loc-2",
              fromStatus: "AVAILABLE",
              toStatus: "AVAILABLE",
              qtyBase: 4,
            },
          ],
        },
        META,
        mockDb,
      ),
    ).rejects.toThrow(/tidak mencukupi untuk transfer/i);
  });

  it("rejects creating a customer return for a product that was never dispatched", async () => {
    const mockDb = {
      warehouse: {
        findUnique: vi.fn(async () => ({
          id: "wh-1",
          code: "WH01",
          timezone: "Asia/Jakarta",
          isActive: true,
        })),
      },
      location: {
        findUnique: vi.fn(async () => ({
          id: "loc-rcv",
          warehouseId: "wh-1",
          isActive: true,
        })),
      },
      product: {
        findMany: vi.fn(async () => [
          { id: "prod-1", sku: "SKU-NEVER-SHIPPED", baseUom: "PCS" },
        ]),
      },
      inventoryMovement: {
        findMany: vi.fn(async () => []),
      },
      returnOrderItem: {
        findMany: vi.fn(async () => []),
      },
    } as unknown as PrismaClient;

    await expect(
      createReturn(
        makeActor(),
        {
          warehouseId: "wh-1",
          type: "CUSTOMER_RETURN",
          receivingLocationId: "loc-rcv",
          reason: "Rusak",
          items: [{ productId: "prod-1", returnedBaseQty: 1 }],
        },
        META,
        mockDb,
      ),
    ).rejects.toThrow(/belum pernah dikirim/i);
  });

  it("rejects creating an adjustment that reduces stock below reserved quantity", async () => {
    const mockDb = {
      warehouse: {
        findUnique: vi.fn(async () => ({
          id: "wh-1",
          code: "WH01",
          timezone: "Asia/Jakarta",
          isActive: true,
        })),
      },
      product: {
        findMany: vi.fn(async () => [
          { id: "prod-1", sku: "SKU-1", baseUom: "PCS", isActive: true },
        ]),
      },
      location: {
        findMany: vi.fn(async () => [
          { id: "loc-1", code: "BIN-A1", isActive: true },
        ]),
      },
      inventoryBalance: {
        findMany: vi.fn(async () => [
          {
            locationId: "loc-1",
            productId: "prod-1",
            status: "AVAILABLE",
            qtyOnHand: 10,
            qtyReserved: 6,
          },
        ]),
      },
    } as unknown as PrismaClient;

    await expect(
      createAdjustment(
        makeActor(),
        {
          warehouseId: "wh-1",
          reason: "Hitung ulang",
          submitImmediately: true,
          items: [
            {
              locationId: "loc-1",
              productId: "prod-1",
              stockStatus: "AVAILABLE",
              actualQty: 4,
            },
          ],
        },
        META,
        mockDb,
      ),
    ).rejects.toThrow(/sedang dicadangkan/i);
  });

  it("blocks linked CUSTOMER_RETURN from exceeding warehouse-wide dispatched cap after an unlinked return", async () => {
    const mockDb = {
      warehouse: {
        findUnique: vi.fn(async () => ({
          id: "wh-1",
          code: "WH01",
          timezone: "Asia/Jakarta",
          isActive: true,
        })),
      },
      location: {
        findUnique: vi.fn(async () => ({
          id: "loc-rcv",
          warehouseId: "wh-1",
          isActive: true,
        })),
      },
      shipment: {
        findUnique: vi.fn(async () => ({
          id: "shp-1",
          code: "SHP-001",
          warehouseId: "wh-1",
          status: "DISPATCHED",
          deliveryOrder: {
            salesOrderId: "so-1",
            items: [{ productId: "prod-1", dispatchedBaseQty: 10 }],
          },
        })),
      },
      salesOrder: {
        findUnique: vi.fn(async () => ({
          id: "so-1",
          code: "SO-001",
          warehouseId: "wh-1",
          status: "FULFILLED",
          items: [{ productId: "prod-1", dispatchedBaseQty: 10 }],
        })),
      },
      product: {
        findMany: vi.fn(async () => [
          { id: "prod-1", sku: "SKU-1", baseUom: "PCS" },
        ]),
      },
      inventoryMovement: {
        findMany: vi.fn(async () => [{ productId: "prod-1", qtyDelta: -10 }]),
      },
      returnOrderItem: {
        // Shipment/SO linked queries return 0, but warehouse-wide query sees the prior 10-unit unlinked return
        findMany: vi.fn(
          async ({
            where,
          }: {
            where?: { returnOrder?: { shipmentId?: string; OR?: unknown } };
          }) => {
            if (where?.returnOrder?.shipmentId || where?.returnOrder?.OR) {
              return [];
            }
            return [{ productId: "prod-1", returnedBaseQty: 10 }];
          },
        ),
      },
    } as unknown as PrismaClient;

    await expect(
      createReturn(
        makeActor(),
        {
          warehouseId: "wh-1",
          type: "CUSTOMER_RETURN",
          receivingLocationId: "loc-rcv",
          shipmentId: "shp-1",
          reason: "Duplicate return attempt via shipment link",
          items: [{ productId: "prod-1", returnedBaseQty: 10 }],
        },
        META,
        mockDb,
      ),
    ).rejects.toThrow(/melebihi total jumlah yang pernah dikirim/i);
  });

  it("allows manager with discrepancy:approve to cancel DRAFT status-change transfer but blocks same-status location transfer", async () => {
    const manager = makeActor({
      userId: "user-mgr",
      roles: ["WAREHOUSE_MANAGER"],
      permissions: new Set(["discrepancy:approve"]),
    });

    const makeTransferDb = (fromStatus: string, toStatus: string) => {
      const tx = {
        internalTransfer: {
          findUnique: vi.fn(async () => ({
            id: "trf-1",
            code: "TRF-WH01-202612-0001",
            fromWarehouseId: "wh-1",
            status: "DRAFT",
            items: [{ fromStatus, toStatus }],
          })),
          update: vi.fn(async () => ({
            id: "trf-1",
            code: "TRF-WH01-202612-0001",
            status: "CANCELLED",
          })),
        },
        auditLog: { create: vi.fn(async () => ({})) },
      };
      return {
        $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
      } as unknown as PrismaClient;
    };

    const cancelled = await cancelTransfer(
      manager,
      "trf-1",
      META,
      makeTransferDb("QUARANTINE", "AVAILABLE"),
    );
    expect(cancelled.status).toBe("CANCELLED");

    await expect(
      cancelTransfer(
        manager,
        "trf-1",
        META,
        makeTransferDb("AVAILABLE", "AVAILABLE"),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("allows manager with return:approve to cancel INSPECTED SUPPLIER_RETURN/DISPOSAL return but blocks CUSTOMER_RETURN", async () => {
    const manager = makeActor({
      userId: "user-mgr",
      roles: ["WAREHOUSE_MANAGER"],
      permissions: new Set(["return:approve"]),
    });

    const makeReturnDb = (
      type: "SUPPLIER_RETURN" | "CUSTOMER_RETURN",
      disposition: "DISPOSAL" | "RESTOCK_AVAILABLE",
    ) => {
      const tx = {
        returnOrder: {
          findUnique: vi.fn(async () => ({
            id: "ret-1",
            code: "RET-WH01-202612-0001",
            warehouseId: "wh-1",
            type,
            status: "INSPECTED",
            items: [{ disposition }],
          })),
          update: vi.fn(async () => ({
            id: "ret-1",
            code: "RET-WH01-202612-0001",
            status: "CANCELLED",
          })),
        },
        auditLog: { create: vi.fn(async () => ({})) },
      };
      return {
        $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
      } as unknown as PrismaClient;
    };

    const cancelled = await cancelReturn(
      manager,
      "ret-1",
      META,
      makeReturnDb("SUPPLIER_RETURN", "DISPOSAL"),
    );
    expect(cancelled.status).toBe("CANCELLED");

    await expect(
      cancelReturn(
        manager,
        "ret-1",
        META,
        makeReturnDb("CUSTOMER_RETURN", "RESTOCK_AVAILABLE"),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("restricts adjustment schema stockStatus to AVAILABLE, QUARANTINE, and DAMAGED", () => {
    const valid = createAdjustmentSchema.safeParse({
      warehouseId: "wh-1",
      reason: "Physical count correction",
      items: [
        {
          locationId: "loc-1",
          productId: "prod-1",
          stockStatus: "QUARANTINE",
          actualQty: 8,
        },
      ],
    });
    expect(valid.success).toBe(true);

    for (const forbiddenStatus of ["STAGED", "IN_TRANSIT"]) {
      const invalid = createAdjustmentSchema.safeParse({
        warehouseId: "wh-1",
        reason: "Should fail",
        items: [
          {
            locationId: "loc-1",
            productId: "prod-1",
            stockStatus: forbiddenStatus,
            actualQty: 5,
          },
        ],
      });
      expect(invalid.success).toBe(false);
    }
  });

  it("computes canActorApproveBySoD accurately on getAdjustmentById for involved vs independent approvers", async () => {
    const mockDb = {
      inventoryAdjustment: {
        findUnique: vi.fn(async () => ({
          id: "adj-sod",
          code: "ADJ-WH01-202612-0099",
          status: "PENDING_APPROVAL",
          reason: "Cycle count variance",
          rejectionReason: null,
          warehouseId: "wh-1",
          requestedById: "user-req",
          warehouse: { id: "wh-1", code: "WH01", name: "Gudang 1" },
          stockCount: {
            id: "sc-1",
            code: "SC-WH01-202612-0001",
            createdById: "user-creator",
            countedById: "user-counter",
            items: [{ countedById: "user-counter", recountedById: "user-recounter" }],
          },
          requestedBy: { id: "user-req", employeeCode: "EMP-1", fullName: "Req" },
          approvedBy: null,
          rejectedBy: null,
          approvedAt: null,
          rejectedAt: null,
          postedAt: null,
          createdAt: new Date("2026-12-10T00:00:00Z"),
          items: [],
        })),
      },
    } as unknown as PrismaClient;

    const involvedRecounter = await getAdjustmentById(
      makeActor({ userId: "user-recounter" }),
      "adj-sod",
      mockDb,
    );
    expect(involvedRecounter.canActorApproveBySoD).toBe(false);

    const independentMgr = await getAdjustmentById(
      makeActor({ userId: "user-mgr" }),
      "adj-sod",
      mockDb,
    );
    expect(independentMgr.canActorApproveBySoD).toBe(true);
  });
});

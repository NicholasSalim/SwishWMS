import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { AppError } from "@/lib/errors";
import type { AuthenticatedActor } from "@/server/security/rbac";
import {
  approveSalesOrder,
  cancelSalesOrder,
  createSalesOrder,
  getSalesOrderById,
  reserveSalesOrderStock,
  updateSalesOrder,
} from "./so.service";

const META = { ipAddress: "127.0.0.1", userAgent: "vitest" };

function makeActor(
  overrides: Partial<AuthenticatedActor> = {},
): AuthenticatedActor {
  return {
    userId: "user-admin",
    employeeCode: "EMP-0001",
    email: "admin@example.com",
    fullName: "Warehouse Admin",
    mustChangePassword: false,
    roles: ["WAREHOUSE_ADMIN"],
    permissions: new Set([
      "so:read",
      "so:manage",
      "so:approve",
      "do:manage",
    ]),
    warehouseIds: new Set(["wh-1"]),
    ...overrides,
  };
}

describe("outbound so.service", () => {
  it("creates a DRAFT Sales Order with UoM conversion and writes an audit log without touching stock", async () => {
    const createdItems: unknown[] = [];
    const auditCalls: unknown[] = [];

    const mockTx = {
      documentSequence: {
        upsert: vi.fn(async () => ({ lastNumber: 1 })),
      },
      salesOrder: {
        create: vi.fn(
          async ({
            data,
          }: {
            data: { code: string; status: string; items: { create: unknown[] } };
          }) => {
            createdItems.push(...data.items.create);
            return {
              id: "so-1",
              code: data.code,
              status: data.status,
              warehouseId: "wh-1",
              customerId: "cust-1",
              createdAt: new Date(),
            };
          },
        ),
      },
      auditLog: {
        create: vi.fn(async ({ data }: { data: unknown }) => {
          auditCalls.push(data);
        }),
      },
    };

    const mockDb = {
      warehouse: {
        findUnique: vi.fn(async () => ({
          id: "wh-1",
          code: "WH01",
          timezone: "Asia/Jakarta",
          isActive: true,
        })),
      },
      customer: {
        findUnique: vi.fn(async () => ({
          id: "cust-1",
          code: "CUST-001",
          name: "PT Pelanggan",
          isActive: true,
        })),
      },
      product: {
        findMany: vi.fn(async () => [
          {
            id: "prod-1",
            sku: "PKG-BOX-4030",
            name: "Kardus",
            baseUom: "PCS",
            isActive: true,
            uomConversions: [{ uomCode: "BDL", conversionFactor: 20 }],
          },
        ]),
      },
      inventoryBalance: {
        findMany: vi.fn(async () => [
          { productId: "prod-1", qtyOnHand: 100, qtyReserved: 0 },
        ]),
      },
      $transaction: vi.fn(
        async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx),
      ),
    } as unknown as PrismaClient;

    const result = await createSalesOrder(
      makeActor(),
      {
        warehouseId: "wh-1",
        customerId: "cust-1",
        customerPoRef: "CPO-100",
        items: [
          {
            productId: "prod-1",
            uomCode: "BDL",
            orderedQty: 3,
            unitPrice: 180000,
          },
        ],
      },
      META,
      mockDb,
    );

    expect(result.status).toBe("DRAFT");
    expect(result.code).toMatch(/^SO-WH01-\d{6}-0001$/);
    expect(createdItems).toEqual([
      {
        productId: "prod-1",
        uomCode: "BDL",
        orderedQty: 3,
        orderedBaseQty: 60,
        unitPrice: 180000,
        notes: null,
      },
    ]);
    expect(auditCalls).toHaveLength(1);
  });

  it("rejects Sales Order creation for an unassigned warehouse", async () => {
    const actor = makeActor({ warehouseIds: new Set(["wh-2"]) });
    await expect(
      createSalesOrder(
        actor,
        {
          warehouseId: "wh-1",
          customerId: "cust-1",
          items: [{ productId: "prod-1", uomCode: "PCS", orderedQty: 5 }],
        },
        META,
        {} as PrismaClient,
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 });
  });

  it("rejects updating a non-DRAFT Sales Order", async () => {
    const mockDb = {
      salesOrder: {
        findUnique: vi.fn(async () => ({
          id: "so-1",
          code: "SO-WH01-202612-0001",
          warehouseId: "wh-1",
          customerId: "cust-1",
          status: "APPROVED",
          expectedDate: null,
          customerPoRef: null,
          notes: null,
        })),
      },
    } as unknown as PrismaClient;

    await expect(
      updateSalesOrder(
        makeActor(),
        "so-1",
        { notes: "ubah" },
        META,
        mockDb,
      ),
    ).rejects.toThrow(AppError);
  });

  it("enforces separation of duties when approving a Sales Order", async () => {
    const mockDb = {
      salesOrder: {
        findUnique: vi.fn(async () => ({
          id: "so-1",
          code: "SO-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "DRAFT",
          createdById: "user-admin",
          items: [
            {
              id: "item-1",
              productId: "prod-1",
              orderedBaseQty: 10,
              reservedBaseQty: 0,
              dispatchedBaseQty: 0,
              product: { id: "prod-1", sku: "SKU-1", name: "Item 1", baseUom: "PCS" },
            },
          ],
        })),
      },
    } as unknown as PrismaClient;

    await expect(
      approveSalesOrder(
        makeActor({ userId: "user-admin" }),
        "so-1",
        { allowPartial: false },
        META,
        mockDb,
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 });
  });

  it("rejects strict approval when storage stock is insufficient", async () => {
    const draftSo = {
      id: "so-1",
      code: "SO-WH01-202612-0001",
      warehouseId: "wh-1",
      status: "DRAFT",
      createdById: "user-creator",
      items: [
        {
          id: "item-1",
          productId: "prod-1",
          orderedBaseQty: 10,
          reservedBaseQty: 0,
          dispatchedBaseQty: 0,
          product: { id: "prod-1", sku: "SKU-1", name: "Item 1", baseUom: "PCS" },
        },
      ],
    };

    const mockTx = {
      salesOrder: {
        findUnique: vi.fn(async () => draftSo),
        updateMany: vi.fn(async () => ({ count: 1 })),
      },
      inventoryBalance: {
        findMany: vi.fn(async () => [
          {
            id: "bal-1",
            locationId: "loc-a1",
            productId: "prod-1",
            qtyOnHand: 10,
            qtyReserved: 6, // only 4 available
          },
        ]),
      },
    };

    const mockDb = {
      salesOrder: {
        findUnique: vi.fn(async () => draftSo),
      },
      $transaction: vi.fn(
        async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx),
      ),
    } as unknown as PrismaClient;

    await expect(
      approveSalesOrder(
        makeActor({ userId: "user-manager" }),
        "so-1",
        { allowPartial: false },
        META,
        mockDb,
      ),
    ).rejects.toThrow(/tidak mencukupi/i);
  });

  it("approves and reserves stock across multiple storage bins in deterministic order", async () => {
    const reservedBalances = new Map<string, { onHand: number; reserved: number }>([
      ["loc-a1", { onHand: 6, reserved: 2 }], // 4 available
      ["loc-a2", { onHand: 10, reserved: 0 }], // 10 available
    ]);
    const createdReservations: Array<{ locationId: string; qty: number }> = [];
    const itemUpdates: Array<{ id: string; increment: number }> = [];

    const draftSo = {
      id: "so-1",
      code: "SO-WH01-202612-0001",
      warehouseId: "wh-1",
      status: "DRAFT",
      createdById: "user-creator",
      items: [
        {
          id: "item-1",
          productId: "prod-1",
          orderedBaseQty: 10,
          reservedBaseQty: 0,
          dispatchedBaseQty: 0,
          product: { id: "prod-1", sku: "SKU-1", name: "Item 1", baseUom: "PCS" },
        },
      ],
    };

    const mockTx = {
      salesOrder: {
        updateMany: vi.fn(async () => ({ count: 1 })),
        findUnique: vi
          .fn()
          .mockResolvedValueOnce(draftSo)
          .mockResolvedValueOnce({
            id: "so-1",
            code: "SO-WH01-202612-0001",
            status: "APPROVED",
            approvedAt: new Date(),
          }),
      },
      location: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
          id: where.id,
          warehouseId: "wh-1",
        })),
      },
      inventoryBalance: {
        findMany: vi.fn(async () => [
          {
            id: "bal-1",
            locationId: "loc-a1",
            productId: "prod-1",
            qtyOnHand: 6,
            qtyReserved: 2,
          },
          {
            id: "bal-2",
            locationId: "loc-a2",
            productId: "prod-1",
            qtyOnHand: 10,
            qtyReserved: 0,
          },
        ]),
        upsert: vi.fn(async () => ({ id: "bal-x" })),
        findUnique: vi.fn(
          async ({
            where,
          }: {
            where: {
              warehouseId_locationId_productId_status: { locationId: string };
            };
          }) => {
            const locId =
              where.warehouseId_locationId_productId_status.locationId;
            const entry = reservedBalances.get(locId)!;
            return {
              id: `bal-${locId}`,
              qtyOnHand: entry.onHand,
              qtyReserved: entry.reserved,
            };
          },
        ),
        update: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string };
            data: { qtyReserved: number };
          }) => {
            const locId = where.id.replace("bal-", "");
            const entry = reservedBalances.get(locId)!;
            entry.reserved = data.qtyReserved;
            return { id: where.id, qtyReserved: data.qtyReserved };
          },
        ),
      },
      inventoryReservation: {
        findUnique: vi.fn(async () => null),
        create: vi.fn(
          async ({ data }: { data: { locationId: string; qty: number } }) => {
            createdReservations.push({
              locationId: data.locationId,
              qty: data.qty,
            });
            return { id: `res-${createdReservations.length}`, ...data };
          },
        ),
      },
      salesOrderItem: {
        update: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string };
            data: { reservedBaseQty: { increment: number } };
          }) => {
            itemUpdates.push({
              id: where.id,
              increment: data.reservedBaseQty.increment,
            });
          },
        ),
      },
      auditLog: {
        create: vi.fn(async () => ({})),
      },
    };

    const mockDb = {
      salesOrder: {
        findUnique: vi.fn(async () => ({
          id: "so-1",
          code: "SO-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "DRAFT",
          createdById: "user-creator",
          items: [
            {
              id: "item-1",
              productId: "prod-1",
              orderedBaseQty: 10,
              reservedBaseQty: 0,
              dispatchedBaseQty: 0,
              product: { id: "prod-1", sku: "SKU-1", name: "Item 1", baseUom: "PCS" },
            },
          ],
        })),
      },
      $transaction: vi.fn(
        async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx),
      ),
    } as unknown as PrismaClient;

    const res = await approveSalesOrder(
      makeActor({ userId: "user-manager" }),
      "so-1",
      { allowPartial: false },
      META,
      mockDb,
    );

    expect(res.salesOrder.status).toBe("APPROVED");
    expect(res.reservation.fullyReserved).toBe(true);
    expect(res.reservation.totalReservedNow).toBe(10);
    expect(createdReservations).toEqual([
      { locationId: "loc-a1", qty: 4 },
      { locationId: "loc-a2", qty: 6 },
    ]);
    expect(itemUpdates).toEqual([{ id: "item-1", increment: 10 }]);
  });

  it("reserves additional stock on an APPROVED SO with unreserved remainder", async () => {
    const createdReservations: Array<{ locationId: string; qty: number }> = [];
    const approvedSo = {
      id: "so-1",
      code: "SO-WH01-202612-0001",
      warehouseId: "wh-1",
      status: "APPROVED",
      items: [
        {
          id: "item-1",
          productId: "prod-1",
          orderedBaseQty: 10,
          reservedBaseQty: 4,
          dispatchedBaseQty: 0,
          product: { id: "prod-1", sku: "SKU-1", name: "Item 1", baseUom: "PCS" },
        },
      ],
    };

    const mockTx = {
      salesOrder: {
        findUnique: vi.fn(async () => approvedSo),
      },
      location: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
          id: where.id,
          warehouseId: "wh-1",
        })),
      },
      inventoryBalance: {
        findMany: vi.fn(async () => [
          {
            id: "bal-1",
            locationId: "loc-b1",
            productId: "prod-1",
            qtyOnHand: 5,
            qtyReserved: 0,
          },
        ]),
        upsert: vi.fn(async () => ({ id: "bal-1" })),
        findUnique: vi.fn(async () => ({
          id: "bal-1",
          qtyOnHand: 5,
          qtyReserved: 0,
        })),
        update: vi.fn(async () => ({ id: "bal-1", qtyReserved: 5 })),
      },
      inventoryReservation: {
        findUnique: vi.fn(async () => null),
        create: vi.fn(
          async ({ data }: { data: { locationId: string; qty: number } }) => {
            createdReservations.push({
              locationId: data.locationId,
              qty: data.qty,
            });
            return { id: "res-2", ...data };
          },
        ),
      },
      salesOrderItem: {
        update: vi.fn(async () => ({})),
      },
      auditLog: {
        create: vi.fn(async () => ({})),
      },
    };

    const mockDb = {
      salesOrder: {
        findUnique: vi.fn(async () => ({
          id: "so-1",
          code: "SO-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "APPROVED",
          items: [
            {
              id: "item-1",
              productId: "prod-1",
              orderedBaseQty: 10,
              reservedBaseQty: 4,
              dispatchedBaseQty: 0,
              product: { id: "prod-1", sku: "SKU-1", name: "Item 1", baseUom: "PCS" },
            },
          ],
        })),
      },
      $transaction: vi.fn(
        async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx),
      ),
    } as unknown as PrismaClient;

    const result = await reserveSalesOrderStock(
      makeActor(),
      "so-1",
      META,
      mockDb,
    );

    expect(result.reservation.totalReservedNow).toBe(5);
    expect(result.reservation.fullyReserved).toBe(false);
    expect(createdReservations).toEqual([{ locationId: "loc-b1", qty: 5 }]);
  });

  it("cancels an APPROVED Sales Order and releases all ACTIVE reservations", async () => {
    const releasedIds: string[] = [];
    let balanceUpdatedReserved: number | null = null;

    const mockTx = {
      inventoryReservation: {
        findMany: vi.fn(async () => [{ id: "res-1" }]),
        findUnique: vi.fn(async () => ({
          id: "res-1",
          warehouseId: "wh-1",
          locationId: "loc-a1",
          productId: "prod-1",
          qty: 8,
          status: "ACTIVE",
        })),
        update: vi.fn(
          async ({ where }: { where: { id: string } }) => {
            releasedIds.push(where.id);
            return { id: where.id, status: "CANCELLED" };
          },
        ),
      },
      inventoryBalance: {
        upsert: vi.fn(async () => ({ id: "bal-1" })),
        findUnique: vi.fn(async () => ({
          id: "bal-1",
          qtyOnHand: 20,
          qtyReserved: 8,
        })),
        update: vi.fn(
          async ({ data }: { data: { qtyReserved: number } }) => {
            balanceUpdatedReserved = data.qtyReserved;
            return { id: "bal-1", qtyReserved: data.qtyReserved };
          },
        ),
      },
      salesOrderItem: {
        updateMany: vi.fn(async () => ({ count: 1 })),
      },
      salesOrder: {
        findUnique: vi.fn(async () => ({
          id: "so-1",
          code: "SO-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "APPROVED",
          items: [{ id: "item-1", dispatchedBaseQty: 0, reservedBaseQty: 8 }],
        })),
        update: vi.fn(async () => ({
          id: "so-1",
          code: "SO-WH01-202612-0001",
          status: "CANCELLED",
          cancelledAt: new Date(),
        })),
      },
      auditLog: {
        create: vi.fn(async () => ({})),
      },
    };

    const mockDb = {
      salesOrder: {
        findUnique: vi.fn(async () => ({
          id: "so-1",
          code: "SO-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "APPROVED",
          items: [
            { id: "item-1", dispatchedBaseQty: 0, reservedBaseQty: 8 },
          ],
        })),
      },
      $transaction: vi.fn(
        async (fn: (tx: typeof mockTx) => Promise<unknown>) => fn(mockTx),
      ),
    } as unknown as PrismaClient;

    const cancelled = await cancelSalesOrder(makeActor(), "so-1", META, mockDb);
    expect(cancelled.status).toBe("CANCELLED");
    expect(releasedIds).toEqual(["res-1"]);
    expect(balanceUpdatedReserved).toBe(0);
  });

  it("rejects cancelling a Sales Order that already has dispatched items", async () => {
    const mockDb = {
      salesOrder: {
        findUnique: vi.fn(async () => ({
          id: "so-1",
          code: "SO-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "APPROVED",
          items: [
            { id: "item-1", dispatchedBaseQty: 2, reservedBaseQty: 0 },
          ],
        })),
      },
    } as unknown as PrismaClient;

    await expect(
      cancelSalesOrder(makeActor(), "so-1", META, mockDb),
    ).rejects.toThrow(/sudah memiliki barang terkirim/i);
  });

  it("computes freeReservedBaseQty on getSalesOrderById by subtracting open picking allocations", async () => {
    const mockDb = {
      salesOrder: {
        findUnique: vi.fn(async () => ({
          id: "so-1",
          code: "SO-WH01-202612-0005",
          warehouseId: "wh-1",
          status: "APPROVED",
          expectedDate: null,
          customerPoRef: null,
          notes: null,
          warehouse: { id: "wh-1", code: "WH01", name: "Gudang Utama" },
          customer: {
            id: "cust-1",
            code: "CUST-1",
            name: "PT Customer",
            contactName: null,
            phone: null,
            address: null,
          },
          createdBy: { id: "user-1", employeeCode: "EMP-1", fullName: "Admin" },
          approvedBy: { id: "user-2", employeeCode: "EMP-2", fullName: "Mgr" },
          approvedAt: new Date("2026-12-10T00:00:00Z"),
          cancelledAt: null,
          createdAt: new Date("2026-12-10T00:00:00Z"),
          updatedAt: new Date("2026-12-10T00:00:00Z"),
          items: [
            {
              id: "soi-1",
              productId: "prod-1",
              orderedQty: 10,
              uomCode: "PCS",
              conversionFactor: 1,
              orderedBaseQty: 10,
              reservedBaseQty: 10,
              dispatchedBaseQty: 0,
              product: {
                id: "prod-1",
                sku: "SKU-1",
                name: "Item 1",
                baseUom: "PCS",
                uomConversions: [],
              },
            },
            {
              id: "soi-2",
              productId: "prod-2",
              orderedQty: 10,
              uomCode: "PCS",
              conversionFactor: 1,
              orderedBaseQty: 10,
              reservedBaseQty: 6,
              dispatchedBaseQty: 0,
              product: {
                id: "prod-2",
                sku: "SKU-2",
                name: "Item 2",
                baseUom: "PCS",
                uomConversions: [],
              },
            },
          ],
        })),
      },
      inventoryBalance: { findMany: vi.fn(async () => []) },
      inventoryReservation: { findMany: vi.fn(async () => []) },
      deliveryOrderItem: { findMany: vi.fn(async () => []) },
      pickingTask: {
        findMany: vi.fn(async () => [
          {
            requiredBaseQty: 10,
            pickedBaseQty: 0,
            deliveryOrderItem: { salesOrderItemId: "soi-1" },
          },
          {
            requiredBaseQty: 4,
            pickedBaseQty: 1,
            deliveryOrderItem: { salesOrderItemId: "soi-2" },
          },
        ]),
      },
    } as unknown as PrismaClient;

    const detail = await getSalesOrderById(makeActor(), "so-1", mockDb);
    expect(detail.items[0]?.freeReservedBaseQty).toBe(0);
    expect(detail.items[1]?.freeReservedBaseQty).toBe(3);
  });
});

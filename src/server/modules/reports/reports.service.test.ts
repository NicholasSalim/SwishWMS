import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "@/server/security/rbac";
import {
  getDashboardOperationalSummary,
  getExceptionsReport,
  getMovementReport,
  getPerformanceReport,
  getStockReport,
  getUserActivityReport,
} from "./reports.service";

function makeActor(
  overrides: Partial<AuthenticatedActor> = {},
): AuthenticatedActor {
  return {
    userId: "emp-1",
    employeeCode: "EMP-001",
    fullName: "Manager Gudang",
    email: "manager@example.com",
    mustChangePassword: false,
    roles: ["WAREHOUSE_MANAGER"],
    permissions: new Set(["report:read"]),
    warehouseIds: new Set(["wh-1"]),
    ...overrides,
  };
}

describe("reports.service", () => {
  it("rejects actors without report:read permission", async () => {
    const actor = makeActor({ permissions: new Set(["inventory:read"]) });
    const db = {} as PrismaClient;

    await expect(getStockReport(actor, {}, db)).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    });
    await expect(getMovementReport(actor, {}, db)).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    });
    await expect(getPerformanceReport(actor, {}, db)).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    });
    await expect(getExceptionsReport(actor, {}, db)).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    });
    await expect(getUserActivityReport(actor, {}, db)).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    });
  });

  it("rejects requests targeting an unassigned warehouse", async () => {
    const actor = makeActor({ warehouseIds: new Set(["wh-1"]) });
    const db = {} as PrismaClient;

    await expect(
      getStockReport(actor, { warehouseId: "wh-999" }, db),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      statusCode: 403,
    });
  });

  it("computes stock summary and identifies low-stock SKUs against product.minStock", async () => {
    const actor = makeActor();
    const db = {
      inventoryBalance: {
        groupBy: vi
          .fn()
          .mockResolvedValueOnce([
            {
              status: "AVAILABLE",
              _sum: { qtyOnHand: 15, qtyReserved: 5 },
            },
            {
              status: "DAMAGED",
              _sum: { qtyOnHand: 2, qtyReserved: 0 },
            },
          ])
          .mockResolvedValueOnce([
            {
              productId: "prod-1",
              _sum: { qtyOnHand: 15, qtyReserved: 5 },
            },
          ]),
        findMany: vi.fn().mockResolvedValue([
          {
            id: "bal-1",
            warehouse: { id: "wh-1", code: "WH-JKT", name: "Jakarta" },
            location: {
              id: "loc-1",
              code: "A-01",
              name: "Rack A1",
              type: "STORAGE",
            },
            product: {
              id: "prod-1",
              sku: "SKU-001",
              name: "Widget A",
              baseUom: "PCS",
              minStock: 20,
            },
            status: "AVAILABLE",
            qtyOnHand: 15,
            qtyReserved: 5,
          },
        ]),
        count: vi.fn().mockResolvedValue(1),
      },
      product: {
        findMany: vi
          .fn()
          .mockResolvedValue([{ id: "prod-1", minStock: 20 }]),
      },
    } as unknown as PrismaClient;

    const result = await getStockReport(actor, { page: 1, pageSize: 25 }, db);
    expect(result.summary.totalOnHand).toBe(17);
    expect(result.summary.totalAvailable).toBe(10);
    expect(result.summary.totalReserved).toBe(5);
    expect(result.summary.totalDamaged).toBe(2);
    expect(result.summary.lowStockSkuCount).toBe(1);
    expect(result.rows[0]?.isLowStock).toBe(true);
    expect(result.rows[0]?.qtyAvailable).toBe(10);
  });

  it("aggregates inbound and outbound quantities in movement report", async () => {
    const actor = makeActor();
    const now = new Date("2026-12-07T10:00:00Z");
    const db = {
      inventoryMovement: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "mov-1",
            warehouse: { id: "wh-1", code: "WH-JKT", name: "Jakarta" },
            location: { id: "loc-1", code: "RCV-01", name: "Receiving" },
            product: {
              id: "prod-1",
              sku: "SKU-001",
              name: "Widget A",
              baseUom: "PCS",
            },
            movementType: "INBOUND_RECEIPT",
            status: "AVAILABLE",
            qtyDelta: 50,
            balanceAfter: 50,
            referenceType: "GRN",
            referenceCode: "GRN-001",
            reason: null,
            actor: { id: "emp-1", employeeCode: "EMP-001", fullName: "Budi" },
            createdAt: now,
          },
        ]),
        count: vi.fn().mockResolvedValue(1),
        aggregate: vi
          .fn()
          .mockResolvedValueOnce({ _sum: { qtyDelta: 50 } })
          .mockResolvedValueOnce({ _sum: { qtyDelta: -12 } }),
      },
    } as unknown as PrismaClient;

    const result = await getMovementReport(actor, { page: 1, pageSize: 25 }, db);
    expect(result.summary.totalMovements).toBe(1);
    expect(result.summary.totalInboundQty).toBe(50);
    expect(result.summary.totalOutboundQty).toBe(12);
    expect(result.rows).toHaveLength(1);
  });

  it("reconciles inbound and outbound performance metrics", async () => {
    const actor = makeActor();
    const db = {
      purchaseOrder: {
        count: vi.fn().mockResolvedValueOnce(10).mockResolvedValueOnce(7),
      },
      goodsReceiptNote: { count: vi.fn().mockResolvedValue(8) },
      putawayTask: {
        count: vi.fn().mockResolvedValueOnce(6).mockResolvedValueOnce(2),
      },
      salesOrder: {
        count: vi.fn().mockResolvedValueOnce(12).mockResolvedValueOnce(9),
      },
      deliveryOrder: { count: vi.fn().mockResolvedValue(11) },
      pickingTask: {
        count: vi.fn().mockResolvedValueOnce(9).mockResolvedValueOnce(1),
      },
      shipment: {
        count: vi.fn().mockResolvedValueOnce(8).mockResolvedValueOnce(6),
      },
      inventoryMovement: {
        aggregate: vi
          .fn()
          .mockResolvedValueOnce({ _sum: { qtyDelta: 300 } })
          .mockResolvedValueOnce({ _sum: { qtyDelta: -210 } }),
      },
    } as unknown as PrismaClient;

    const result = await getPerformanceReport(actor, {}, db);
    expect(result.inbound.totalPos).toBe(10);
    expect(result.inbound.receivedPos).toBe(7);
    expect(result.inbound.totalReceivedUnits).toBe(300);
    expect(result.outbound.totalSos).toBe(12);
    expect(result.outbound.deliveredShipments).toBe(6);
    expect(result.outbound.totalDispatchedUnits).toBe(210);
    expect(db.goodsReceiptNote.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          receiving: { status: "CONFIRMED" },
        }),
      }),
    );
    expect(db.inventoryMovement.aggregate).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            { movementType: "INBOUND_RECEIPT" },
            { movementType: "REVERSAL", referenceType: "GRN_REVERSAL" },
          ],
        }),
      }),
    );
  });

  it("returns only permission-matched pending tasks on dashboard operational summary", async () => {
    const pickerActor = makeActor({
      roles: ["WAREHOUSE_OPERATOR"],
      permissions: new Set(["picking:execute"]),
    });
    const db = {
      pickingTask: { count: vi.fn().mockResolvedValue(4) },
    } as unknown as PrismaClient;

    const summary = await getDashboardOperationalSummary(pickerActor, db);
    expect(summary.tasks).toEqual([
      {
        key: "pendingPicks",
        href: "/outbound/picking",
        count: 4,
        tone: "warning",
      },
    ]);
  });

  it("returns paginated adjustments and discrepancies in exceptions report", async () => {
    const actor = makeActor();
    const now = new Date("2026-12-07T03:00:00Z");
    const db = {
      discrepancy: {
        count: vi.fn().mockResolvedValueOnce(2).mockResolvedValueOnce(3),
        findMany: vi.fn().mockResolvedValue([
          {
            id: "disc-1",
            type: "SHORTAGE",
            status: "OPEN",
            warehouse: { code: "WH-JKT" },
            product: { sku: "SKU-1", name: "Item 1", baseUom: "PCS" },
            expectedQty: 10,
            actualQty: 8,
            reportedBy: { fullName: "Ani" },
            createdAt: now,
          },
        ]),
      },
      inventoryBalance: {
        aggregate: vi
          .fn()
          .mockResolvedValueOnce({ _sum: { qtyOnHand: 4 } })
          .mockResolvedValueOnce({ _sum: { qtyOnHand: 3 } }),
      },
      inventoryAdjustment: {
        count: vi
          .fn()
          .mockResolvedValueOnce(1)
          .mockResolvedValueOnce(5)
          .mockResolvedValueOnce(6),
        findMany: vi.fn().mockResolvedValue([
          {
            id: "adj-1",
            code: "ADJ-001",
            status: "POSTED",
            reason: "Damaged",
            warehouse: { code: "WH-JKT", name: "Jakarta" },
            requestedBy: { employeeCode: "EMP-1", fullName: "Budi" },
            approvedBy: { employeeCode: "EMP-2", fullName: "Siti" },
            items: [{ qtyDelta: -2 }],
            createdAt: now,
          },
        ]),
      },
    } as unknown as PrismaClient;

    const result = await getExceptionsReport(
      actor,
      { page: 1, pageSize: 25, discrepancyPage: 1, discrepancyPageSize: 25 },
      db,
    );
    expect(result.summary.openDiscrepancies).toBe(2);
    expect(result.summary.quarantineQty).toBe(4);
    expect(result.summary.damagedQty).toBe(3);
    expect(result.adjustments).toHaveLength(1);
    expect(result.discrepancies).toHaveLength(1);
    expect(result.discrepancyPagination.total).toBe(3);
  });

  it("scopes user activity report to actor warehouses", async () => {
    const actor = makeActor();
    const now = new Date("2026-12-07T03:00:00Z");
    const db = {
      auditLog: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: "log-1",
            action: "GRN_CONFIRMED",
            entityType: "GoodsReceiptNote",
            entityId: "grn-1",
            actor: { id: "emp-1", employeeCode: "EMP-1", fullName: "Budi" },
            warehouse: { id: "wh-1", code: "WH-JKT", name: "Jakarta" },
            createdAt: now,
          },
        ]),
        count: vi.fn().mockResolvedValue(1),
      },
    } as unknown as PrismaClient;

    const managerActor = makeActor({
      permissions: new Set(["report:read", "stock_count:approve"]),
    });
    const result = await getUserActivityReport(
      managerActor,
      { dateFrom: "2026-12-07", dateTo: "2026-12-07" },
      db,
    );
    expect(result.rows).toHaveLength(1);
    expect(result.pagination.total).toBe(1);

    await expect(
      getUserActivityReport(
        actor,
        { dateFrom: "2026-12-07", dateTo: "2026-12-07" },
        db,
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });
});

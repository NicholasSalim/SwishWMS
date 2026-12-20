import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "@/server/db/prisma";
import {
  canAccessInboundTab,
  canAccessInventoryTab,
  canAccessOutboundTab,
  canAccessUserActivityReport,
} from "@/lib/navigation-access";
import { forbiddenError } from "@/lib/errors";
import { normalizePagination, buildPaginationMeta } from "@/server/db/utils";
import {
  computeAvailableQty,
  decimalToNumber,
  roundQty,
} from "@/server/modules/inventory/inventory.service";
import {
  assertAuthorized,
  hasPermission,
  resolveAllowedWarehouseIds,
  type AuthenticatedActor,
} from "@/server/security/rbac";
import type {
  ExceptionsReportQuery,
  MovementReportQuery,
  PerformanceReportQuery,
  StockReportQuery,
  UserActivityReportQuery,
} from "./reports.schema";


const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function buildDateRangeFilter(dateFrom?: string, dateTo?: string) {
  if (!dateFrom && !dateTo) return undefined;
  const range: { gte?: Date; lte?: Date } = {};
  if (dateFrom && dateFrom !== "") {
    range.gte = DATE_ONLY_PATTERN.test(dateFrom)
      ? new Date(`${dateFrom}T00:00:00.000+07:00`)
      : new Date(dateFrom);
  }
  if (dateTo && dateTo !== "") {
    range.lte = DATE_ONLY_PATTERN.test(dateTo)
      ? new Date(`${dateTo}T23:59:59.999+07:00`)
      : new Date(dateTo);
  }
  return Object.keys(range).length > 0 ? range : undefined;
}

/**
 * 1. Stock & Location Report (with low-stock alerts reconciled against product.minStock).
 */
export async function getStockReport(
  actor: AuthenticatedActor,
  query: Partial<StockReportQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "report:read" });

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );
  const { page, pageSize } = normalizePagination(query);

  if (allowedWarehouseIds.length === 0) {
    return {
      rows: [],
      summary: {
        totalOnHand: 0,
        totalAvailable: 0,
        totalReserved: 0,
        totalQuarantine: 0,
        totalDamaged: 0,
        totalStaged: 0,
        lowStockSkuCount: 0,
      },
      pagination: buildPaginationMeta(page, pageSize, 0),
    };
  }

  const baseWhere: Prisma.InventoryBalanceWhereInput = {
    warehouseId: { in: allowedWarehouseIds },
    qtyOnHand: { gt: 0 },
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { product: { sku: { contains: query.search, mode: "insensitive" } } },
            { product: { name: { contains: query.search, mode: "insensitive" } } },
            { location: { code: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  // Compute per-product total available in allowed warehouses to identify low-stock SKUs accurately
  // Include products that only have non-AVAILABLE balances (e.g. QUARANTINE/DAMAGED/STAGED -> 0 available)
  const [groupedByStatus, balancesByProductStatus, productsWithMinStock] =
    await Promise.all([
      db.inventoryBalance.groupBy({
        by: ["status"],
        where: { warehouseId: { in: allowedWarehouseIds }, qtyOnHand: { gt: 0 } },
        _sum: { qtyOnHand: true, qtyReserved: true },
      }),
      db.inventoryBalance.groupBy({
        by: ["productId", "status"],
        where: {
          warehouseId: { in: allowedWarehouseIds },
          qtyOnHand: { gt: 0 },
        },
        _sum: { qtyOnHand: true, qtyReserved: true },
      }),
      db.product.findMany({
        where: { isActive: true, minStock: { gt: 0 } },
        select: { id: true, minStock: true },
        take: 5000,
      }),
    ]);

  const productsPresentInWarehouse = new Set<string>();
  const productAvailMap = new Map<string, number>();
  for (const b of balancesByProductStatus) {
    productsPresentInWarehouse.add(b.productId);
    if (b.status === "AVAILABLE" || b.status === undefined) {
      const avail = roundQty(
        Math.max(
          0,
          decimalToNumber(b._sum.qtyOnHand) -
            decimalToNumber(b._sum.qtyReserved),
        ),
      );
      productAvailMap.set(
        b.productId,
        roundQty((productAvailMap.get(b.productId) ?? 0) + avail),
      );
    }
  }

  const lowStockProductIds = new Set<string>();
  for (const p of productsWithMinStock) {
    if (!productsPresentInWarehouse.has(p.id)) {
      continue;
    }
    const avail = productAvailMap.get(p.id) ?? 0;
    if (avail < p.minStock) {
      lowStockProductIds.add(p.id);
    }
  }

  const where: Prisma.InventoryBalanceWhereInput = query.lowStockOnly
    ? { ...baseWhere, productId: { in: Array.from(lowStockProductIds) } }
    : baseWhere;

  const [rows, total] = await Promise.all([
    db.inventoryBalance.findMany({
      where,
      orderBy: [
        { warehouse: { code: "asc" } },
        { product: { sku: "asc" } },
        { location: { code: "asc" } },
      ],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        location: { select: { id: true, code: true, name: true, type: true } },
        product: {
          select: {
            id: true,
            sku: true,
            name: true,
            baseUom: true,
            minStock: true,
          },
        },
      },
    }),
    db.inventoryBalance.count({ where }),
  ]);

  let totalOnHand = 0;
  let totalAvailable = 0;
  let totalReserved = 0;
  let totalQuarantine = 0;
  let totalDamaged = 0;
  let totalStaged = 0;

  for (const b of groupedByStatus) {
    const onHand = decimalToNumber(b._sum.qtyOnHand);
    const reserved = decimalToNumber(b._sum.qtyReserved);
    totalOnHand = roundQty(totalOnHand + onHand);
    totalReserved = roundQty(totalReserved + reserved);
    if (b.status === "AVAILABLE") {
      totalAvailable = roundQty(totalAvailable + Math.max(0, onHand - reserved));
    } else if (b.status === "QUARANTINE") {
      totalQuarantine = roundQty(totalQuarantine + onHand);
    } else if (b.status === "DAMAGED") {
      totalDamaged = roundQty(totalDamaged + onHand);
    } else if (b.status === "STAGED") {
      totalStaged = roundQty(totalStaged + onHand);
    }
  }

  return {
    rows: rows.map((r) => {
      const qtyOnHand = decimalToNumber(r.qtyOnHand);
      const qtyReserved = decimalToNumber(r.qtyReserved);
      return {
        id: r.id,
        warehouse: r.warehouse,
        location: r.location,
        product: r.product,
        status: r.status,
        qtyOnHand,
        qtyReserved,
        qtyAvailable: computeAvailableQty(r.status, qtyOnHand, qtyReserved),
        isLowStock: lowStockProductIds.has(r.product.id),
      };
    }),
    summary: {
      totalOnHand,
      totalAvailable,
      totalReserved,
      totalQuarantine,
      totalDamaged,
      totalStaged,
      lowStockSkuCount: lowStockProductIds.size,
    },
    pagination: buildPaginationMeta(page, pageSize, total),
  };
}

/**
 * 2. Movement History Report (with date range, movement type & warehouse filters).
 */
export async function getMovementReport(
  actor: AuthenticatedActor,
  query: Partial<MovementReportQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "report:read" });

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );
  const { page, pageSize } = normalizePagination(query);

  if (allowedWarehouseIds.length === 0) {
    return {
      rows: [],
      summary: { totalMovements: 0, totalInboundQty: 0, totalOutboundQty: 0 },
      pagination: buildPaginationMeta(page, pageSize, 0),
    };
  }

  const createdAt = buildDateRangeFilter(query.dateFrom, query.dateTo);
  const where: Prisma.InventoryMovementWhereInput = {
    warehouseId: { in: allowedWarehouseIds },
    ...(query.movementType ? { movementType: query.movementType } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(createdAt ? { createdAt } : {}),
    ...(query.search
      ? {
          OR: [
            { referenceCode: { contains: query.search, mode: "insensitive" } },
            { product: { sku: { contains: query.search, mode: "insensitive" } } },
            { product: { name: { contains: query.search, mode: "insensitive" } } },
            { location: { code: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [rows, total, inboundAgg, outboundAgg] = await Promise.all([
    db.inventoryMovement.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        location: { select: { id: true, code: true, name: true } },
        product: { select: { id: true, sku: true, name: true, baseUom: true } },
        actor: { select: { id: true, employeeCode: true, fullName: true } },
      },
    }),
    db.inventoryMovement.count({ where }),
    db.inventoryMovement.aggregate({
      where: { ...where, qtyDelta: { gt: 0 } },
      _sum: { qtyDelta: true },
    }),
    db.inventoryMovement.aggregate({
      where: { ...where, qtyDelta: { lt: 0 } },
      _sum: { qtyDelta: true },
    }),
  ]);

  return {
    rows: rows.map((r) => ({
      id: r.id,
      warehouse: r.warehouse,
      location: r.location,
      product: r.product,
      movementType: r.movementType,
      status: r.status,
      qtyDelta: decimalToNumber(r.qtyDelta),
      balanceAfter: decimalToNumber(r.balanceAfter),
      referenceType: r.referenceType,
      referenceCode: r.referenceCode,
      reason: r.reason,
      actor: r.actor,
      createdAt: r.createdAt,
    })),
    summary: {
      totalMovements: total,
      totalInboundQty: decimalToNumber(inboundAgg._sum.qtyDelta),
      totalOutboundQty: Math.abs(decimalToNumber(outboundAgg._sum.qtyDelta)),
    },
    pagination: buildPaginationMeta(page, pageSize, total),
  };
}

/**
 * 3. Inbound & Outbound Performance Report (reconciled directly with transactions).
 */
export async function getPerformanceReport(
  actor: AuthenticatedActor,
  query: Partial<PerformanceReportQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "report:read" });

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );

  if (allowedWarehouseIds.length === 0) {
    return {
      inbound: {
        totalPos: 0,
        receivedPos: 0,
        confirmedGrns: 0,
        completedPutaways: 0,
        pendingPutaways: 0,
        totalReceivedUnits: 0,
      },
      outbound: {
        totalSos: 0,
        fulfilledSos: 0,
        totalDos: 0,
        completedPicks: 0,
        pendingPicks: 0,
        dispatchedShipments: 0,
        deliveredShipments: 0,
        totalDispatchedUnits: 0,
      },
    };
  }

  const createdAt = buildDateRangeFilter(query.dateFrom, query.dateTo);
  const whFilter = { in: allowedWarehouseIds };

  const [
    totalPos,
    receivedPos,
    confirmedGrns,
    completedPutaways,
    pendingPutaways,
    inboundUnitsAgg,
    totalSos,
    fulfilledSos,
    totalDos,
    completedPicks,
    pendingPicks,
    dispatchedShipments,
    deliveredShipments,
    outboundUnitsAgg,
  ] = await Promise.all([
    db.purchaseOrder.count({
      where: { warehouseId: whFilter, ...(createdAt ? { createdAt } : {}) },
    }),
    db.purchaseOrder.count({
      where: {
        warehouseId: whFilter,
        status: "RECEIVED",
        ...(createdAt ? { createdAt } : {}),
      },
    }),
    db.goodsReceiptNote.count({
      where: {
        warehouseId: whFilter,
        receiving: { status: "CONFIRMED" },
        ...(createdAt ? { confirmedAt: createdAt } : {}),
      },
    }),
    db.putawayTask.count({
      where: {
        warehouseId: whFilter,
        status: "COMPLETED",
        ...(createdAt ? { completedAt: createdAt } : {}),
      },
    }),
    db.putawayTask.count({
      where: {
        warehouseId: whFilter,
        status: { in: ["PENDING", "IN_PROGRESS"] },
      },
    }),
    db.inventoryMovement.aggregate({
      where: {
        warehouseId: whFilter,
        OR: [
          { movementType: "INBOUND_RECEIPT" },
          { movementType: "REVERSAL", referenceType: "GRN_REVERSAL" },
        ],
        ...(createdAt ? { createdAt } : {}),
      },
      _sum: { qtyDelta: true },
    }),
    db.salesOrder.count({
      where: { warehouseId: whFilter, ...(createdAt ? { createdAt } : {}) },
    }),
    db.salesOrder.count({
      where: {
        warehouseId: whFilter,
        status: "FULFILLED",
        ...(createdAt ? { createdAt } : {}),
      },
    }),
    db.deliveryOrder.count({
      where: { warehouseId: whFilter, ...(createdAt ? { createdAt } : {}) },
    }),
    db.pickingTask.count({
      where: {
        warehouseId: whFilter,
        status: "COMPLETED",
        ...(createdAt ? { pickedAt: createdAt } : {}),
      },
    }),
    db.pickingTask.count({
      where: {
        warehouseId: whFilter,
        status: { in: ["PENDING", "IN_PROGRESS"] },
      },
    }),
    db.shipment.count({
      where: {
        warehouseId: whFilter,
        status: { in: ["DISPATCHED", "DELIVERED", "PARTIALLY_DELIVERED"] },
        ...(createdAt ? { dispatchedAt: createdAt } : {}),
      },
    }),
    db.shipment.count({
      where: {
        warehouseId: whFilter,
        status: "DELIVERED",
        ...(createdAt ? { pod: { is: { receivedAt: createdAt } } } : {}),
      },
    }),
    db.inventoryMovement.aggregate({
      where: {
        warehouseId: whFilter,
        movementType: "OUTBOUND_DISPATCH",
        ...(createdAt ? { createdAt } : {}),
      },
      _sum: { qtyDelta: true },
    }),
  ]);

  return {
    inbound: {
      totalPos,
      receivedPos,
      confirmedGrns,
      completedPutaways,
      pendingPutaways,
      totalReceivedUnits: decimalToNumber(inboundUnitsAgg._sum.qtyDelta),
    },
    outbound: {
      totalSos,
      fulfilledSos,
      totalDos,
      completedPicks,
      pendingPicks,
      dispatchedShipments,
      deliveredShipments,
      totalDispatchedUnits: Math.abs(
        decimalToNumber(outboundUnitsAgg._sum.qtyDelta),
      ),
    },
  };
}

/**
 * 4. Discrepancies, Damage, Quarantine & Adjustments Report.
 */
export async function getExceptionsReport(
  actor: AuthenticatedActor,
  query: Partial<ExceptionsReportQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "report:read" });

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );
  const { page, pageSize } = normalizePagination(query);
  const discrepancyPage = Math.max(1, query.discrepancyPage ?? 1);
  const discrepancyPageSize = Math.min(
    100,
    Math.max(1, query.discrepancyPageSize ?? 25),
  );

  if (allowedWarehouseIds.length === 0) {
    return {
      summary: {
        openDiscrepancies: 0,
        quarantineQty: 0,
        damagedQty: 0,
        pendingAdjustments: 0,
        postedAdjustments: 0,
      },
      adjustments: [],
      discrepancies: [],
      pagination: buildPaginationMeta(page, pageSize, 0),
      discrepancyPagination: {
        page: discrepancyPage,
        pageSize: discrepancyPageSize,
        total: 0,
        totalPages: 1,
      },
    };
  }

  const createdAt = buildDateRangeFilter(query.dateFrom, query.dateTo);
  const whFilter = { in: allowedWarehouseIds };

  const adjWhere: Prisma.InventoryAdjustmentWhereInput = {
    warehouseId: whFilter,
    ...(createdAt ? { createdAt } : {}),
  };
  const discWhere: Prisma.DiscrepancyWhereInput = {
    warehouseId: whFilter,
    ...(createdAt ? { createdAt } : {}),
  };

  const [
    openDiscrepancies,
    quarantineAgg,
    damagedAgg,
    pendingAdjustments,
    postedAdjustments,
    adjustments,
    totalAdjustments,
    discrepancies,
    totalDiscrepancies,
  ] = await Promise.all([
    db.discrepancy.count({
      where: { warehouseId: whFilter, status: "OPEN" },
    }),
    db.inventoryBalance.aggregate({
      where: {
        warehouseId: whFilter,
        status: "QUARANTINE",
        qtyOnHand: { gt: 0 },
      },
      _sum: { qtyOnHand: true },
    }),
    db.inventoryBalance.aggregate({
      where: {
        warehouseId: whFilter,
        status: "DAMAGED",
        qtyOnHand: { gt: 0 },
      },
      _sum: { qtyOnHand: true },
    }),
    db.inventoryAdjustment.count({
      where: { warehouseId: whFilter, status: "PENDING_APPROVAL" },
    }),
    db.inventoryAdjustment.count({
      where: {
        warehouseId: whFilter,
        status: "POSTED",
        ...(createdAt ? { createdAt } : {}),
      },
    }),
    db.inventoryAdjustment.findMany({
      where: adjWhere,
      orderBy: [{ createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        warehouse: { select: { code: true, name: true } },
        requestedBy: { select: { employeeCode: true, fullName: true } },
        approvedBy: { select: { employeeCode: true, fullName: true } },
        items: { select: { qtyDelta: true } },
      },
    }),
    db.inventoryAdjustment.count({ where: adjWhere }),
    db.discrepancy.findMany({
      where: discWhere,
      orderBy: [{ createdAt: "desc" }],
      skip: (discrepancyPage - 1) * discrepancyPageSize,
      take: discrepancyPageSize,
      include: {
        warehouse: { select: { code: true } },
        product: { select: { sku: true, name: true, baseUom: true } },
        reportedBy: { select: { fullName: true } },
      },
    }),
    db.discrepancy.count({ where: discWhere }),
  ]);

  return {
    summary: {
      openDiscrepancies,
      quarantineQty: decimalToNumber(quarantineAgg._sum.qtyOnHand),
      damagedQty: decimalToNumber(damagedAgg._sum.qtyOnHand),
      pendingAdjustments,
      postedAdjustments,
    },
    adjustments: adjustments.map((a) => ({
      id: a.id,
      code: a.code,
      status: a.status,
      reason: a.reason,
      warehouse: a.warehouse,
      requestedBy: a.requestedBy,
      approvedBy: a.approvedBy,
      itemCount: a.items.length,
      netDelta: roundQty(
        a.items.reduce((sum, i) => sum + decimalToNumber(i.qtyDelta), 0),
      ),
      createdAt: a.createdAt,
    })),
    discrepancies: discrepancies.map((d) => ({
      id: d.id,
      type: d.type,
      status: d.status,
      warehouseCode: d.warehouse.code,
      product: d.product,
      expectedQty: decimalToNumber(d.expectedQty),
      actualQty: decimalToNumber(d.actualQty),
      reportedBy: d.reportedBy.fullName,
      createdAt: d.createdAt,
    })),
    pagination: {
      page,
      pageSize,
      total: totalAdjustments,
      totalPages: Math.max(1, Math.ceil(totalAdjustments / pageSize)),
    },
    discrepancyPagination: {
      page: discrepancyPage,
      pageSize: discrepancyPageSize,
      total: totalDiscrepancies,
      totalPages: Math.max(
        1,
        Math.ceil(totalDiscrepancies / discrepancyPageSize),
      ),
    },
  };
}

/**
 * 5. User Activity Report (audit events scoped to actor's assigned warehouses).
 */
export async function getUserActivityReport(
  actor: AuthenticatedActor,
  query: Partial<UserActivityReportQuery>,
  db: PrismaClient = defaultPrisma,
) {
  if (!canAccessUserActivityReport(actor.permissions)) {
    throw forbiddenError(
      "Anda tidak memiliki izin untuk mengakses laporan aktivitas pengguna.",
    );
  }

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );
  const { page, pageSize } = normalizePagination(query);

  if (allowedWarehouseIds.length === 0) {
    return {
      rows: [],
      pagination: buildPaginationMeta(page, pageSize, 0),
    };
  }

  const createdAt = buildDateRangeFilter(query.dateFrom, query.dateTo);
  const where: Prisma.AuditLogWhereInput = {
    warehouseId: { in: allowedWarehouseIds },
    ...(createdAt ? { createdAt } : {}),
    ...(query.search
      ? {
          OR: [
            { action: { contains: query.search, mode: "insensitive" } },
            { entityType: { contains: query.search, mode: "insensitive" } },
            { actor: { fullName: { contains: query.search, mode: "insensitive" } } },
            { actor: { employeeCode: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.auditLog.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        actor: { select: { id: true, employeeCode: true, fullName: true } },
        warehouse: { select: { id: true, code: true, name: true } },
      },
    }),
    db.auditLog.count({ where }),
  ]);

  return {
    rows: rows.map((r) => ({
      id: r.id,
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      actor: r.actor,
      warehouse: r.warehouse,
      createdAt: r.createdAt,
    })),
    pagination: buildPaginationMeta(page, pageSize, total),
  };
}

/**
 * 6. Dashboard Pending Tasks & Operational Metrics (strictly permission & warehouse scoped).
 */
export async function getDashboardOperationalSummary(
  actor: AuthenticatedActor,
  db: PrismaClient = defaultPrisma,
) {
  const allowedWarehouseIds = Array.from(actor.warehouseIds);
  if (allowedWarehouseIds.length === 0) {
    return { tasks: [] };
  }

  const whFilter = { in: allowedWarehouseIds };
  const tasks: Array<{
    key: string;
    href: string;
    count: number;
    tone: "default" | "warning";
  }> = [];

  const queries: Array<Promise<void>> = [];

  if (
    canAccessInboundTab(actor.permissions, "putaway") &&
    (hasPermission(actor, "putaway:execute") ||
      hasPermission(actor, "report:read"))
  ) {
    queries.push(
      db.putawayTask
        .count({
          where: {
            warehouseId: whFilter,
            status: { in: ["PENDING", "IN_PROGRESS"] },
          },
        })
        .then((count) => {
          tasks.push({
            key: "pendingPutaways",
            href: "/inbound/putaway",
            count,
            tone: count > 0 ? "warning" : "default",
          });
        }),
    );
  }

  if (
    canAccessOutboundTab(actor.permissions, "picking") &&
    (hasPermission(actor, "picking:execute") ||
      hasPermission(actor, "do:manage") ||
      hasPermission(actor, "report:read"))
  ) {
    queries.push(
      db.pickingTask
        .count({
          where: {
            warehouseId: whFilter,
            status: { in: ["PENDING", "IN_PROGRESS"] },
          },
        })
        .then((count) => {
          tasks.push({
            key: "pendingPicks",
            href: "/outbound/picking",
            count,
            tone: count > 0 ? "warning" : "default",
          });
        }),
    );
  }

  if (
    canAccessOutboundTab(actor.permissions, "packing") &&
    (hasPermission(actor, "checking:verify") ||
      hasPermission(actor, "packing:execute") ||
      hasPermission(actor, "report:read"))
  ) {
    queries.push(
      db.deliveryOrder
        .count({
          where: {
            warehouseId: whFilter,
            status: { in: ["PICKED", "CHECKING"] },
          },
        })
        .then((count) => {
          tasks.push({
            key: "pendingCheckPack",
            href: "/outbound/packing",
            count,
            tone: count > 0 ? "warning" : "default",
          });
        }),
    );
  }

  if (
    canAccessOutboundTab(actor.permissions, "shipments") &&
    (hasPermission(actor, "dispatch:post") ||
      hasPermission(actor, "report:read"))
  ) {
    queries.push(
      db.shipment
        .count({
          where: { warehouseId: whFilter, status: "STAGED" },
        })
        .then((count) => {
          tasks.push({
            key: "stagedShipments",
            href: "/outbound/shipments",
            count,
            tone: count > 0 ? "warning" : "default",
          });
        }),
    );
  }

  if (
    canAccessInventoryTab(actor.permissions, "adjustments") &&
    (hasPermission(actor, "inventory.adjustment:approve") ||
      hasPermission(actor, "inventory.adjustment:create") ||
      hasPermission(actor, "report:read"))
  ) {
    queries.push(
      db.inventoryAdjustment
        .count({
          where: { warehouseId: whFilter, status: "PENDING_APPROVAL" },
        })
        .then((count) => {
          tasks.push({
            key: "pendingAdjustments",
            href: "/inventory/adjustments",
            count,
            tone: count > 0 ? "warning" : "default",
          });
        }),
    );
  }

  if (
    canAccessInboundTab(actor.permissions, "discrepancies") &&
    (hasPermission(actor, "discrepancy:approve") ||
      hasPermission(actor, "discrepancy:investigate") ||
      hasPermission(actor, "report:read"))
  ) {
    queries.push(
      db.discrepancy
        .count({
          where: { warehouseId: whFilter, status: "OPEN" },
        })
        .then((count) => {
          tasks.push({
            key: "openDiscrepancies",
            href: "/inbound/discrepancies",
            count,
            tone: count > 0 ? "warning" : "default",
          });
        }),
    );
  }

  if (
    canAccessInventoryTab(actor.permissions, "stock-counts") &&
    (hasPermission(actor, "stock_count:execute") ||
      hasPermission(actor, "stock_count:approve") ||
      hasPermission(actor, "report:read"))
  ) {
    queries.push(
      db.stockCount
        .count({
          where: {
            warehouseId: whFilter,
            status: { in: ["IN_PROGRESS", "PENDING_REVIEW"] },
          },
        })
        .then((count) => {
          tasks.push({
            key: "activeStockCounts",
            href: "/inventory/stock-counts",
            count,
            tone: count > 0 ? "warning" : "default",
          });
        }),
    );
  }

  if (
    canAccessInventoryTab(actor.permissions, "returns") &&
    (hasPermission(actor, "return:manage") ||
      hasPermission(actor, "report:read"))
  ) {
    queries.push(
      db.returnOrder
        .count({
          where: {
            warehouseId: whFilter,
            status: { in: ["REGISTERED", "INSPECTED"] },
          },
        })
        .then((count) => {
          tasks.push({
            key: "pendingReturns",
            href: "/inventory/returns",
            count,
            tone: count > 0 ? "warning" : "default",
          });
        }),
    );
  }

  await Promise.all(queries);

  const order = [
    "pendingPutaways",
    "pendingPicks",
    "pendingCheckPack",
    "stagedShipments",
    "pendingAdjustments",
    "openDiscrepancies",
    "activeStockCounts",
    "pendingReturns",
  ];
  tasks.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));

  return { tasks };
}

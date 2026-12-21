import type { Prisma, PrismaClient } from "@prisma/client";
import {
  forbiddenError,
  notFoundError,
  validationError,
} from "@/lib/errors";
import { assertValidQtyForUom } from "@/lib/uom";
import { prisma as defaultPrisma } from "@/server/db/prisma";
import { normalizePagination, buildPaginationMeta } from "@/server/db/utils";
import type { RequestMeta } from "@/server/http/route";
import { nextDocumentCode } from "@/server/modules/documents/sequence.service";
import {
  decimalToNumber,
  roundQty,
} from "@/server/modules/inventory/inventory.service";
import { writeAuditLog } from "@/server/security/audit";
import {
  assertAnyPermission,
  assertAuthorized,
  assertSeparationOfDuties,
  hasPermission,
  hasWarehouseAccess,
  resolveAllowedWarehouseIds,
  type AuthenticatedActor,
} from "@/server/security/rbac";
import {
  createStockCountSchema,
  recordRecountSchema,
  recordStockCountItemsSchema,
  requestRecountSchema,
  type CreateStockCountInput,
  type ListStockCountsQuery,
  type RecordRecountInput,
  type RecordStockCountItemsInput,
  type RequestRecountInput,
} from "./inventory-control.schema";


function assertCanReadStockCounts(actor: AuthenticatedActor) {
  assertAnyPermission(
    actor,
    ["stock_count:execute", "stock_count:approve", "report:read"],
    "Anda tidak memiliki izin untuk melihat stock opname.",
  );
}

async function lockStockCountRow(tx: Prisma.TransactionClient, id: string) {
  if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "stock_counts" WHERE "id" = ${id} FOR UPDATE
    `;
  }
}

export async function listStockCounts(
  actor: AuthenticatedActor,
  query: Partial<ListStockCountsQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadStockCounts(actor);

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );
  const { page, pageSize } = normalizePagination(query);

  if (allowedWarehouseIds.length === 0) {
    return {
      stockCounts: [],
      pagination: buildPaginationMeta(page, pageSize, 0),
    };
  }

  const where: Prisma.StockCountWhereInput = {
    warehouseId: { in: allowedWarehouseIds },
    ...(query.type ? { type: query.type } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { code: { contains: query.search, mode: "insensitive" } },
            { notes: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.stockCount.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        createdBy: { select: { id: true, employeeCode: true, fullName: true } },
        _count: { select: { items: true, adjustments: true } },
      },
    }),
    db.stockCount.count({ where }),
  ]);

  return {
    stockCounts: rows.map((row) => ({
      id: row.id,
      code: row.code,
      type: row.type,
      isBlind: row.isBlind,
      status: row.status,
      notes: row.notes,
      warehouse: row.warehouse,
      createdBy: row.createdBy,
      itemCount: row._count.items,
      adjustmentCount: row._count.adjustments,
      submittedAt: row.submittedAt,
      completedAt: row.completedAt,
      createdAt: row.createdAt,
    })),
    pagination: buildPaginationMeta(page, pageSize, total),
  };
}

export async function getStockCountById(
  actor: AuthenticatedActor,
  id: string,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadStockCounts(actor);

  const count = await db.stockCount.findUnique({
    where: { id },
    include: {
      warehouse: { select: { id: true, code: true, name: true } },
      createdBy: { select: { id: true, employeeCode: true, fullName: true } },
      countedBy: { select: { id: true, employeeCode: true, fullName: true } },
      approvedBy: { select: { id: true, employeeCode: true, fullName: true } },
      adjustments: {
        select: { id: true, code: true, status: true, createdAt: true },
      },
      items: {
        orderBy: [{ location: { code: "asc" } }, { product: { sku: "asc" } }],
        include: {
          location: { select: { id: true, code: true, name: true, type: true } },
          product: { select: { id: true, sku: true, name: true, baseUom: true } },
        },
      },
    },
  });

  if (!count) {
    throw notFoundError("Sesi stock opname tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, count.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang stock opname ini.");
  }

  // Blind count hides expected & variance quantities while IN_PROGRESS, and also
  // during PENDING_REVIEW for anyone who lacks stock_count:approve (supervisors/managers).
  const canViewBlindSystemQty = hasPermission(actor, "stock_count:approve");
  const hideSystemQty =
    count.isBlind &&
    (count.status === "IN_PROGRESS" ||
      (count.status === "PENDING_REVIEW" && !canViewBlindSystemQty));

  const involvedPerformerIds = new Set<string>([count.createdById]);
  if (count.countedById) involvedPerformerIds.add(count.countedById);
  for (const it of count.items) {
    if (it.countedById) involvedPerformerIds.add(it.countedById);
    if (it.recountedById) involvedPerformerIds.add(it.recountedById);
  }
  const canActorApproveBySoD = !involvedPerformerIds.has(actor.userId);

  return {
    id: count.id,
    code: count.code,
    type: count.type,
    isBlind: count.isBlind,
    hideSystemQty,
    canActorApproveBySoD,
    status: count.status,
    notes: count.notes,
    warehouse: count.warehouse,
    createdBy: count.createdBy,
    countedBy: count.countedBy,
    approvedBy: count.approvedBy,
    submittedAt: count.submittedAt,
    completedAt: count.completedAt,
    createdAt: count.createdAt,
    adjustments: count.adjustments,
    items: count.items.map((it) => ({
      id: it.id,
      location: it.location,
      product: it.product,
      stockStatus: it.stockStatus,
      expectedQty: hideSystemQty ? null : decimalToNumber(it.expectedQty),
      countedQty: it.countedQty !== null ? decimalToNumber(it.countedQty) : null,
      recountQty: it.recountQty !== null ? decimalToNumber(it.recountQty) : null,
      varianceQty:
        hideSystemQty || it.varianceQty === null
          ? null
          : decimalToNumber(it.varianceQty),
      needsRecount: it.needsRecount,
      investigationNote: it.investigationNote,
    })),
  };
}

/**
 * Starts a Full Stock Opname or Cycle Count by snapshotting current balances
 * in the warehouse (optionally filtered by locations/products for cycle counts).
 */
export async function createStockCount(
  actor: AuthenticatedActor,
  rawInput: CreateStockCountInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = createStockCountSchema.parse(rawInput);
  assertAuthorized(actor, {
    permission: "stock_count:execute",
    warehouseId: input.warehouseId,
  });

  const warehouse = await db.warehouse.findUnique({
    where: { id: input.warehouseId },
    select: { id: true, code: true, timezone: true, isActive: true },
  });
  if (!warehouse || !warehouse.isActive) {
    throw validationError("Gudang tidak ditemukan atau tidak aktif.");
  }

  if (input.locationIds && input.locationIds.length > 0) {
    const validLocCount = await db.location.count({
      where: {
        id: { in: input.locationIds },
        warehouseId: warehouse.id,
        isActive: true,
      },
    });
    if (validLocCount !== new Set(input.locationIds).size) {
      throw validationError(
        "Sebagian lokasi yang dipilih tidak ditemukan atau tidak aktif pada gudang ini.",
      );
    }
  }
  if (input.productIds && input.productIds.length > 0) {
    const validProdCount = await db.product.count({
      where: { id: { in: input.productIds }, isActive: true },
    });
    if (validProdCount !== new Set(input.productIds).size) {
      throw validationError(
        "Sebagian produk yang dipilih tidak ditemukan atau tidak aktif.",
      );
    }
  }

  const balanceWhere: Prisma.InventoryBalanceWhereInput = {
    warehouseId: warehouse.id,
    qtyOnHand: { gt: 0 },
    status: { in: ["AVAILABLE", "QUARANTINE", "DAMAGED"] },
    ...(input.locationIds && input.locationIds.length > 0
      ? { locationId: { in: input.locationIds } }
      : {}),
    ...(input.productIds && input.productIds.length > 0
      ? { productId: { in: input.productIds } }
      : {}),
  };

  const MAX_STOCK_COUNT_ITEMS = 2000;
  const balances = await db.inventoryBalance.findMany({
    where: balanceWhere,
    orderBy: [{ location: { code: "asc" } }, { product: { sku: "asc" } }],
    take: MAX_STOCK_COUNT_ITEMS + 1,
    select: {
      locationId: true,
      productId: true,
      status: true,
      qtyOnHand: true,
    },
  });

  if (balances.length > MAX_STOCK_COUNT_ITEMS) {
    throw validationError(
      `Jumlah baris saldo melebihi batas maksimum (${MAX_STOCK_COUNT_ITEMS}) per sesi stock opname. Gunakan filter lokasi atau produk (Cycle Count).`,
    );
  }

  if (balances.length === 0) {
    throw validationError(
      "Tidak ada saldo stok aktif yang cocok untuk dibuatkan sesi stock opname.",
    );
  }

  return db.$transaction(async (tx) => {
    const seq = await nextDocumentCode(
      {
        warehouseId: warehouse.id,
        warehouseCode: warehouse.code,
        prefix: "OPN",
        timeZone: warehouse.timezone,
      },
      tx,
    );

    const created = await tx.stockCount.create({
      data: {
        code: seq.code,
        warehouseId: warehouse.id,
        type: input.type,
        isBlind: input.isBlind,
        status: "IN_PROGRESS",
        notes: input.notes || null,
        createdById: actor.userId,
        items: {
          create: balances.map((b) => ({
            locationId: b.locationId,
            productId: b.productId,
            stockStatus: b.status,
            expectedQty: decimalToNumber(b.qtyOnHand),
          })),
        },
      },
      select: {
        id: true,
        code: true,
        type: true,
        isBlind: true,
        status: true,
        warehouseId: true,
      },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "STOCK_COUNT_CREATED",
        entityType: "StockCount",
        entityId: created.id,
        warehouseId: warehouse.id,
        after: {
          code: created.code,
          type: created.type,
          isBlind: created.isBlind,
          itemCount: balances.length,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return { ...created, itemCount: balances.length };
  });
}

export async function recordStockCountItems(
  actor: AuthenticatedActor,
  id: string,
  rawInput: RecordStockCountItemsInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = recordStockCountItemsSchema.parse(rawInput);
  assertAuthorized(actor, { permission: "stock_count:execute" });

  return db.$transaction(async (tx) => {
    await lockStockCountRow(tx, id);

    const count = await tx.stockCount.findUnique({
      where: { id },
      include: {
        items: {
          include: { product: { select: { sku: true, baseUom: true } } },
        },
      },
    });
    if (!count) {
      throw notFoundError("Sesi stock opname tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, count.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang stock opname ini.");
    }
    if (count.status !== "IN_PROGRESS") {
      throw validationError(
        "Input hitungan hanya dapat dilakukan saat status IN_PROGRESS.",
      );
    }

    const itemMap = new Map(count.items.map((i) => [i.id, i]));
    const now = new Date();
    const updates: Array<{
      id: string;
      counted: number;
      variance: number;
      investigationNote?: string | null;
    }> = [];

    for (const entry of input.items) {
      const item = itemMap.get(entry.itemId);
      if (!item) {
        throw validationError("Baris stock opname tidak ditemukan.");
      }
      const counted = roundQty(entry.countedQty);
      if (counted > 0) {
        assertValidQtyForUom(counted, item.product.baseUom, "Jumlah hitungan");
      }
      const expected = decimalToNumber(item.expectedQty);
      const variance = roundQty(counted - expected);
      updates.push({
        id: item.id,
        counted,
        variance,
        investigationNote: entry.investigationNote,
      });
    }

    const UPDATE_CHUNK_SIZE = 25;
    for (let i = 0; i < updates.length; i += UPDATE_CHUNK_SIZE) {
      const chunk = updates.slice(i, i + UPDATE_CHUNK_SIZE);
      await Promise.all(
        chunk.map((u) =>
          tx.stockCountItem.update({
            where: { id: u.id },
            data: {
              countedQty: u.counted,
              varianceQty: u.variance,
              countedById: actor.userId,
              countedAt: now,
              ...(u.investigationNote !== undefined
                ? { investigationNote: u.investigationNote }
                : {}),
            },
          }),
        ),
      );
    }

    await tx.stockCount.update({
      where: { id: count.id },
      data: { countedById: actor.userId },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "STOCK_COUNT_RECORDED",
        entityType: "StockCount",
        entityId: count.id,
        warehouseId: count.warehouseId,
        after: { recordedItems: input.items.length },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return { id: count.id, code: count.code, recordedCount: input.items.length };
  });
}

export async function submitStockCount(
  actor: AuthenticatedActor,
  id: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "stock_count:execute" });

  return db.$transaction(async (tx) => {
    await lockStockCountRow(tx, id);

    const count = await tx.stockCount.findUnique({
      where: { id },
      include: { items: { select: { id: true, countedQty: true } } },
    });
    if (!count) {
      throw notFoundError("Sesi stock opname tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, count.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang stock opname ini.");
    }
    if (count.status !== "IN_PROGRESS") {
      throw validationError(
        "Hanya stock opname berstatus IN_PROGRESS yang dapat diajukan untuk peninjauan.",
      );
    }

    const uncounted = count.items.filter((i) => i.countedQty === null);
    if (uncounted.length > 0) {
      throw validationError(
        `Masih ada ${uncounted.length} baris yang belum dihitung sebelum pengajuan.`,
      );
    }

    const updated = await tx.stockCount.update({
      where: { id: count.id },
      data: {
        status: "PENDING_REVIEW",
        countedById: actor.userId,
        submittedAt: new Date(),
      },
      select: { id: true, code: true, status: true, submittedAt: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "STOCK_COUNT_SUBMITTED",
        entityType: "StockCount",
        entityId: updated.id,
        warehouseId: count.warehouseId,
        before: { status: "IN_PROGRESS" },
        after: { status: "PENDING_REVIEW" },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return updated;
  });
}

export async function requestStockRecount(
  actor: AuthenticatedActor,
  id: string,
  rawInput: RequestRecountInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = requestRecountSchema.parse(rawInput);
  if (
    !hasPermission(actor, "stock_count:approve") &&
    !hasPermission(actor, "discrepancy:investigate")
  ) {
    throw forbiddenError("Anda tidak memiliki izin untuk meminta hitung ulang.");
  }

  return db.$transaction(async (tx) => {
    await lockStockCountRow(tx, id);
    const count = await tx.stockCount.findUnique({
      where: { id },
      select: {
        id: true,
        code: true,
        warehouseId: true,
        status: true,
        isBlind: true,
      },
    });
    if (!count) {
      throw notFoundError("Sesi stock opname tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, count.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang stock opname ini.");
    }
    if (count.isBlind && !hasPermission(actor, "stock_count:approve")) {
      throw forbiddenError(
        "Hanya penyetuju stock opname yang dapat meminta hitung ulang pada sesi blind count.",
      );
    }
    if (count.status !== "PENDING_REVIEW") {
      throw validationError(
        "Permintaan hitung ulang hanya dapat dilakukan pada status PENDING_REVIEW.",
      );
    }

    const result = await tx.stockCountItem.updateMany({
      where: { stockCountId: count.id, id: { in: input.itemIds } },
      data: {
        needsRecount: true,
        ...(input.note ? { investigationNote: input.note } : {}),
      },
    });
    if (result.count !== input.itemIds.length) {
      throw validationError(
        "Sebagian baris yang dipilih tidak termasuk dalam sesi stock opname ini.",
      );
    }

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "STOCK_COUNT_RECOUNT_REQUESTED",
        entityType: "StockCount",
        entityId: count.id,
        warehouseId: count.warehouseId,
        after: { itemIds: input.itemIds, flaggedCount: result.count },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return { id: count.id, flaggedCount: result.count };
  });
}

export async function recordStockRecount(
  actor: AuthenticatedActor,
  id: string,
  rawInput: RecordRecountInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = recordRecountSchema.parse(rawInput);
  assertAuthorized(actor, { permission: "stock_count:execute" });

  return db.$transaction(async (tx) => {
    await lockStockCountRow(tx, id);
    const count = await tx.stockCount.findUnique({
      where: { id },
      include: {
        items: { include: { product: { select: { baseUom: true } } } },
      },
    });
    if (!count) {
      throw notFoundError("Sesi stock opname tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, count.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang stock opname ini.");
    }
    if (count.status !== "PENDING_REVIEW") {
      throw validationError(
        "Hitung ulang hanya dapat disimpan pada status PENDING_REVIEW.",
      );
    }

    const itemMap = new Map(count.items.map((i) => [i.id, i]));
    const now = new Date();
    const recountUpdates: Array<{
      id: string;
      recount: number;
      variance: number;
      investigationNote?: string | null;
    }> = [];

    for (const entry of input.items) {
      const item = itemMap.get(entry.itemId);
      if (!item) {
        throw validationError("Baris stock opname tidak ditemukan.");
      }
      if (!item.needsRecount) {
        throw validationError(
          "Hitung ulang hanya diperbolehkan untuk baris yang diminta hitung ulang oleh supervisor.",
        );
      }
      const recount = roundQty(entry.recountQty);
      if (recount > 0) {
        assertValidQtyForUom(recount, item.product.baseUom, "Jumlah hitung ulang");
      }
      const expected = decimalToNumber(item.expectedQty);
      const variance = roundQty(recount - expected);
      recountUpdates.push({
        id: item.id,
        recount,
        variance,
        investigationNote: entry.investigationNote,
      });
    }

    const UPDATE_CHUNK_SIZE = 25;
    for (let i = 0; i < recountUpdates.length; i += UPDATE_CHUNK_SIZE) {
      const chunk = recountUpdates.slice(i, i + UPDATE_CHUNK_SIZE);
      await Promise.all(
        chunk.map((u) =>
          tx.stockCountItem.update({
            where: { id: u.id },
            data: {
              recountQty: u.recount,
              varianceQty: u.variance,
              needsRecount: false,
              recountedById: actor.userId,
              recountedAt: now,
              ...(u.investigationNote !== undefined
                ? { investigationNote: u.investigationNote }
                : {}),
            },
          }),
        ),
      );
    }

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "STOCK_COUNT_RECOUNT_RECORDED",
        entityType: "StockCount",
        entityId: count.id,
        warehouseId: count.warehouseId,
        after: { recountedItems: input.items.length },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return { id: count.id, recountedCount: input.items.length };
  });
}

/**
 * Approves a PENDING_REVIEW Stock Count.
 * Enforces separation of duties: count creator/performer cannot approve.
 * If any item has a non-zero variance, automatically generates a PENDING_APPROVAL
 * InventoryAdjustment linked to this Stock Count so stock changes flow through
 * controlled adjustment posting.
 */
export async function approveStockCount(
  actor: AuthenticatedActor,
  id: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "stock_count:approve" });

  return db.$transaction(async (tx) => {
    await lockStockCountRow(tx, id);

    const count = await tx.stockCount.findUnique({
      where: { id },
      include: {
        warehouse: { select: { id: true, code: true, timezone: true } },
        items: true,
      },
    });
    if (!count) {
      throw notFoundError("Sesi stock opname tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, count.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang stock opname ini.");
    }
    if (count.status !== "PENDING_REVIEW") {
      throw validationError(
        "Hanya stock opname berstatus PENDING_REVIEW yang dapat disetujui.",
      );
    }

    assertSeparationOfDuties(actor.userId, count.createdById, "Stock Opname");
    if (count.countedById) {
      assertSeparationOfDuties(actor.userId, count.countedById, "Stock Opname");
    }
    for (const item of count.items) {
      if (item.countedById) {
        assertSeparationOfDuties(actor.userId, item.countedById, "Stock Opname");
      }
      if (item.recountedById) {
        assertSeparationOfDuties(actor.userId, item.recountedById, "Stock Opname");
      }
    }

    const pendingRecounts = count.items.filter((i) => i.needsRecount);
    if (pendingRecounts.length > 0) {
      throw validationError(
        `Masih ada ${pendingRecounts.length} baris yang menunggu hasil hitung ulang.`,
      );
    }

    const varianceItems = count.items
      .map((item) => {
        const expected = decimalToNumber(item.expectedQty);
        const finalCount =
          item.recountQty !== null
            ? decimalToNumber(item.recountQty)
            : decimalToNumber(item.countedQty);
        const delta = roundQty(finalCount - expected);
        return { item, expected, finalCount, delta };
      })
      .filter((x) => x.delta !== 0);

    let generatedAdjustment: { id: string; code: string } | null = null;

    if (varianceItems.length > 0) {
      const adjSeq = await nextDocumentCode(
        {
          warehouseId: count.warehouse.id,
          warehouseCode: count.warehouse.code,
          prefix: "ADJ",
          timeZone: count.warehouse.timezone,
        },
        tx,
      );

      generatedAdjustment = await tx.inventoryAdjustment.create({
        data: {
          code: adjSeq.code,
          warehouseId: count.warehouseId,
          stockCountId: count.id,
          status: "PENDING_APPROVAL",
          reason: `Penyesuaian hasil ${count.code}`,
          requestedById: count.countedById ?? count.createdById,
          items: {
            create: varianceItems.map((v) => ({
              locationId: v.item.locationId,
              productId: v.item.productId,
              stockStatus: v.item.stockStatus,
              expectedQty: v.expected,
              actualQty: v.finalCount,
              qtyDelta: v.delta,
              note: v.item.investigationNote,
            })),
          },
        },
        select: { id: true, code: true },
      });
    }

    const completed = await tx.stockCount.update({
      where: { id: count.id },
      data: {
        status: "COMPLETED",
        approvedById: actor.userId,
        completedAt: new Date(),
      },
      select: { id: true, code: true, status: true, completedAt: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "STOCK_COUNT_APPROVED",
        entityType: "StockCount",
        entityId: completed.id,
        warehouseId: count.warehouseId,
        before: { status: "PENDING_REVIEW" },
        after: {
          status: "COMPLETED",
          varianceCount: varianceItems.length,
          generatedAdjustmentCode: generatedAdjustment?.code ?? null,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return { stockCount: completed, generatedAdjustment };
  });
}

export async function cancelStockCount(
  actor: AuthenticatedActor,
  id: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAnyPermission(
    actor,
    ["stock_count:execute", "stock_count:approve"],
    "Anda tidak memiliki izin untuk membatalkan sesi stock opname.",
  );

  return db.$transaction(async (tx) => {
    await lockStockCountRow(tx, id);
    const count = await tx.stockCount.findUnique({
      where: { id },
      select: { id: true, code: true, warehouseId: true, status: true },
    });
    if (!count) {
      throw notFoundError("Sesi stock opname tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, count.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang stock opname ini.");
    }
    if (count.status !== "DRAFT" && count.status !== "IN_PROGRESS") {
      throw validationError(
        "Hanya sesi stock opname berstatus DRAFT atau IN_PROGRESS yang dapat dibatalkan.",
      );
    }

    const cancelled = await tx.stockCount.update({
      where: { id: count.id },
      data: { status: "CANCELLED" },
      select: { id: true, code: true, status: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "STOCK_COUNT_CANCELLED",
        entityType: "StockCount",
        entityId: cancelled.id,
        warehouseId: count.warehouseId,
        before: { status: count.status },
        after: { status: "CANCELLED" },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return cancelled;
  });
}

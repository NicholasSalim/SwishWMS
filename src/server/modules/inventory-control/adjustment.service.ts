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
  postInventoryMovement,
  roundQty,
} from "@/server/modules/inventory/inventory.service";
import { writeAuditLog } from "@/server/security/audit";
import {
  assertAnyPermission,
  assertAuthorized,
  assertSeparationOfDuties,
  hasWarehouseAccess,
  resolveAllowedWarehouseIds,
  type AuthenticatedActor,
} from "@/server/security/rbac";
import {
  createAdjustmentSchema,
  rejectAdjustmentSchema,
  type CreateAdjustmentInput,
  type ListAdjustmentsQuery,
  type RejectAdjustmentInput,
} from "./inventory-control.schema";


function assertCanReadAdjustments(actor: AuthenticatedActor) {
  assertAnyPermission(
    actor,
    ["inventory.adjustment:create", "inventory.adjustment:approve", "report:read"],
    "Anda tidak memiliki izin untuk melihat penyesuaian stok.",
  );
}

async function lockAdjustmentRow(tx: Prisma.TransactionClient, id: string) {
  if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "inventory_adjustments" WHERE "id" = ${id} FOR UPDATE
    `;
  }
}

export async function listAdjustments(
  actor: AuthenticatedActor,
  query: Partial<ListAdjustmentsQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadAdjustments(actor);

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );
  const { page, pageSize } = normalizePagination(query);

  if (allowedWarehouseIds.length === 0) {
    return {
      adjustments: [],
      pagination: buildPaginationMeta(page, pageSize, 0),
    };
  }

  const where: Prisma.InventoryAdjustmentWhereInput = {
    warehouseId: { in: allowedWarehouseIds },
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { code: { contains: query.search, mode: "insensitive" } },
            { reason: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.inventoryAdjustment.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        stockCount: { select: { id: true, code: true } },
        requestedBy: { select: { id: true, employeeCode: true, fullName: true } },
        approvedBy: { select: { id: true, employeeCode: true, fullName: true } },
        _count: { select: { items: true } },
      },
    }),
    db.inventoryAdjustment.count({ where }),
  ]);

  return {
    adjustments: rows.map((row) => ({
      id: row.id,
      code: row.code,
      status: row.status,
      reason: row.reason,
      warehouse: row.warehouse,
      stockCount: row.stockCount,
      requestedBy: row.requestedBy,
      approvedBy: row.approvedBy,
      approvedAt: row.approvedAt,
      postedAt: row.postedAt,
      itemCount: row._count.items,
      createdAt: row.createdAt,
    })),
    pagination: buildPaginationMeta(page, pageSize, total),
  };
}

export async function getAdjustmentById(
  actor: AuthenticatedActor,
  id: string,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadAdjustments(actor);

  const adj = await db.inventoryAdjustment.findUnique({
    where: { id },
    include: {
      warehouse: { select: { id: true, code: true, name: true } },
      stockCount: {
        select: {
          id: true,
          code: true,
          createdById: true,
          countedById: true,
          items: { select: { countedById: true, recountedById: true } },
        },
      },
      requestedBy: { select: { id: true, employeeCode: true, fullName: true } },
      approvedBy: { select: { id: true, employeeCode: true, fullName: true } },
      rejectedBy: { select: { id: true, employeeCode: true, fullName: true } },
      items: {
        orderBy: { createdAt: "asc" },
        include: {
          location: { select: { id: true, code: true, name: true, type: true } },
          product: { select: { id: true, sku: true, name: true, baseUom: true } },
        },
      },
    },
  });

  if (!adj) {
    throw notFoundError("Permintaan penyesuaian stok tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, adj.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang penyesuaian ini.");
  }

  const involvedPerformerIds = new Set<string>([adj.requestedById]);
  if (adj.stockCount) {
    involvedPerformerIds.add(adj.stockCount.createdById);
    if (adj.stockCount.countedById) {
      involvedPerformerIds.add(adj.stockCount.countedById);
    }
    for (const scItem of adj.stockCount.items) {
      if (scItem.countedById) involvedPerformerIds.add(scItem.countedById);
      if (scItem.recountedById) involvedPerformerIds.add(scItem.recountedById);
    }
  }
  const canActorApproveBySoD = !involvedPerformerIds.has(actor.userId);

  return {
    id: adj.id,
    code: adj.code,
    status: adj.status,
    canActorApproveBySoD,
    reason: adj.reason,
    rejectionReason: adj.rejectionReason,
    warehouse: adj.warehouse,
    stockCount: adj.stockCount,
    requestedBy: adj.requestedBy,
    approvedBy: adj.approvedBy,
    approvedAt: adj.approvedAt,
    rejectedBy: adj.rejectedBy,
    rejectedAt: adj.rejectedAt,
    postedAt: adj.postedAt,
    createdAt: adj.createdAt,
    items: adj.items.map((it) => ({
      id: it.id,
      location: it.location,
      product: it.product,
      stockStatus: it.stockStatus,
      expectedQty: decimalToNumber(it.expectedQty),
      actualQty: decimalToNumber(it.actualQty),
      qtyDelta: decimalToNumber(it.qtyDelta),
      note: it.note,
    })),
  };
}

/**
 * Creates an Inventory Adjustment request (DRAFT or PENDING_APPROVAL).
 * Does NOT modify balances until approved & posted by a different authorized approver.
 */
export async function createAdjustment(
  actor: AuthenticatedActor,
  rawInput: CreateAdjustmentInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = createAdjustmentSchema.parse(rawInput);
  assertAuthorized(actor, {
    permission: "inventory.adjustment:create",
    warehouseId: input.warehouseId,
  });

  const warehouse = await db.warehouse.findUnique({
    where: { id: input.warehouseId },
    select: { id: true, code: true, timezone: true, isActive: true },
  });
  if (!warehouse || !warehouse.isActive) {
    throw validationError("Gudang tidak ditemukan atau tidak aktif.");
  }

  const productIds = Array.from(new Set(input.items.map((i) => i.productId)));
  const locationIds = Array.from(new Set(input.items.map((i) => i.locationId)));

  const [products, locations, balances] = await Promise.all([
    db.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, sku: true, baseUom: true, isActive: true },
    }),
    db.location.findMany({
      where: { id: { in: locationIds }, warehouseId: warehouse.id },
      select: { id: true, code: true, isActive: true },
    }),
    db.inventoryBalance.findMany({
      where: {
        warehouseId: warehouse.id,
        productId: { in: productIds },
        locationId: { in: locationIds },
      },
      select: {
        locationId: true,
        productId: true,
        status: true,
        qtyOnHand: true,
        qtyReserved: true,
      },
    }),
  ]);

  const productMap = new Map(products.map((p) => [p.id, p]));
  const locationMap = new Map(locations.map((l) => [l.id, l]));
  const balanceMap = new Map(
    balances.map((b) => [
      `${b.locationId}:${b.productId}:${b.status}`,
      {
        qtyOnHand: decimalToNumber(b.qtyOnHand),
        qtyReserved: decimalToNumber(b.qtyReserved),
      },
    ]),
  );

  const seenKeys = new Set<string>();
  const resolvedItems = input.items.map((item) => {
    const product = productMap.get(item.productId);
    if (!product) {
      throw validationError("Produk pada baris penyesuaian tidak ditemukan.");
    }
    const location = locationMap.get(item.locationId);
    if (!location || !location.isActive) {
      throw validationError(
        "Lokasi pada baris penyesuaian tidak ditemukan atau tidak aktif pada gudang ini.",
      );
    }

    const key = `${item.locationId}:${item.productId}:${item.stockStatus}`;
    if (seenKeys.has(key)) {
      throw validationError(
        `Kombinasi lokasi ${location.code}, produk ${product.sku}, dan status ${item.stockStatus} duplikat.`,
      );
    }
    seenKeys.add(key);

    const actualQty = roundQty(item.actualQty);
    if (actualQty > 0) {
      assertValidQtyForUom(actualQty, product.baseUom, "Jumlah aktual");
    }

    const bal = balanceMap.get(key);
    const expectedQty = bal?.qtyOnHand ?? 0;
    const reservedQty = bal?.qtyReserved ?? 0;
    const qtyDelta = roundQty(actualQty - expectedQty);
    if (qtyDelta === 0) {
      throw validationError(
        `Tidak ada selisih untuk produk ${product.sku} di lokasi ${location.code} (sistem: ${expectedQty}, aktual: ${actualQty}).`,
      );
    }
    if (actualQty < reservedQty) {
      throw validationError(
        `Jumlah aktual ${product.sku} di lokasi ${location.code} (${actualQty}) tidak boleh kurang dari stok yang sedang dicadangkan (${reservedQty} ${product.baseUom}).`,
      );
    }

    return {
      locationId: item.locationId,
      productId: item.productId,
      stockStatus: item.stockStatus,
      expectedQty,
      actualQty,
      qtyDelta,
      note: item.note || null,
    };
  });

  return db.$transaction(async (tx) => {
    const seq = await nextDocumentCode(
      {
        warehouseId: warehouse.id,
        warehouseCode: warehouse.code,
        prefix: "ADJ",
        timeZone: warehouse.timezone,
      },
      tx,
    );

    const created = await tx.inventoryAdjustment.create({
      data: {
        code: seq.code,
        warehouseId: warehouse.id,
        status: input.submitImmediately ? "PENDING_APPROVAL" : "DRAFT",
        reason: input.reason,
        requestedById: actor.userId,
        items: { create: resolvedItems },
      },
      select: { id: true, code: true, status: true, warehouseId: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "INVENTORY_ADJUSTMENT_CREATED",
        entityType: "InventoryAdjustment",
        entityId: created.id,
        warehouseId: warehouse.id,
        after: {
          code: created.code,
          status: created.status,
          itemCount: resolvedItems.length,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return created;
  });
}

export async function submitAdjustment(
  actor: AuthenticatedActor,
  id: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "inventory.adjustment:create" });

  return db.$transaction(async (tx) => {
    await lockAdjustmentRow(tx, id);
    const existing = await tx.inventoryAdjustment.findUnique({
      where: { id },
      select: { id: true, code: true, warehouseId: true, status: true },
    });
    if (!existing) {
      throw notFoundError("Permintaan penyesuaian stok tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, existing.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang penyesuaian ini.");
    }
    if (existing.status !== "DRAFT") {
      throw validationError(
        "Hanya penyesuaian berstatus DRAFT yang dapat diajukan.",
      );
    }

    const updated = await tx.inventoryAdjustment.update({
      where: { id },
      data: { status: "PENDING_APPROVAL" },
      select: { id: true, code: true, status: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "INVENTORY_ADJUSTMENT_SUBMITTED",
        entityType: "InventoryAdjustment",
        entityId: updated.id,
        warehouseId: existing.warehouseId,
        before: { status: "DRAFT" },
        after: { status: "PENDING_APPROVAL" },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return updated;
  });
}

/**
 * Approves a PENDING_APPROVAL adjustment and atomically posts compensating
 * ADJUSTMENT_IN / ADJUSTMENT_OUT movements to the append-only inventory ledger.
 * Strictly enforces separation of duties: requester (and stock-count performer
 * if originated from a Stock Count) cannot approve.
 */
function assertAdjustmentSeparationOfDuties(
  actorUserId: string,
  adjustment: {
    requestedById: string;
    stockCount?: {
      createdById: string;
      countedById: string | null;
      items: Array<{
        countedById: string | null;
        recountedById: string | null;
      }>;
    } | null;
  },
) {
  assertSeparationOfDuties(
    actorUserId,
    adjustment.requestedById,
    "Penyesuaian Stok",
  );
  if (adjustment.stockCount?.countedById) {
    assertSeparationOfDuties(
      actorUserId,
      adjustment.stockCount.countedById,
      "Penyesuaian Stok dari Stock Opname",
    );
  }
  if (adjustment.stockCount?.createdById) {
    assertSeparationOfDuties(
      actorUserId,
      adjustment.stockCount.createdById,
      "Penyesuaian Stok dari Stock Opname",
    );
  }
  if (adjustment.stockCount?.items) {
    for (const scItem of adjustment.stockCount.items) {
      if (scItem.countedById) {
        assertSeparationOfDuties(
          actorUserId,
          scItem.countedById,
          "Penyesuaian Stok dari Stock Opname",
        );
      }
      if (scItem.recountedById) {
        assertSeparationOfDuties(
          actorUserId,
          scItem.recountedById,
          "Penyesuaian Stok dari Stock Opname",
        );
      }
    }
  }
}

export async function approveAndPostAdjustment(
  actor: AuthenticatedActor,
  id: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "inventory.adjustment:approve" });

  return db.$transaction(async (tx) => {
    await lockAdjustmentRow(tx, id);

    const existing = await tx.inventoryAdjustment.findUnique({
      where: { id },
      include: {
        items: true,
        stockCount: {
          select: {
            id: true,
            createdById: true,
            countedById: true,
            items: { select: { countedById: true, recountedById: true } },
          },
        },
      },
    });

    if (!existing) {
      throw notFoundError("Permintaan penyesuaian stok tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, existing.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang penyesuaian ini.");
    }
    if (existing.status !== "PENDING_APPROVAL") {
      throw validationError(
        "Hanya penyesuaian berstatus PENDING_APPROVAL yang dapat disetujui.",
      );
    }

    // Strict separation of duties: requester and any stock count performer cannot approve
    assertAdjustmentSeparationOfDuties(actor.userId, existing);

    for (const item of existing.items) {
      const delta = decimalToNumber(item.qtyDelta);
      if (delta === 0) continue;

      await postInventoryMovement(
        {
          warehouseId: existing.warehouseId,
          locationId: item.locationId,
          productId: item.productId,
          movementType: delta > 0 ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT",
          status: item.stockStatus,
          qtyDelta: delta,
          referenceType: "INVENTORY_ADJUSTMENT",
          referenceId: existing.id,
          referenceCode: existing.code,
          idempotencyKey: `adj-post:${existing.id}:${item.id}`,
          reason: existing.reason,
          actorId: actor.userId,
        },
        tx,
      );
    }

    const now = new Date();
    const posted = await tx.inventoryAdjustment.update({
      where: { id: existing.id },
      data: {
        status: "POSTED",
        approvedById: actor.userId,
        approvedAt: now,
        postedAt: now,
      },
      select: {
        id: true,
        code: true,
        status: true,
        approvedAt: true,
        postedAt: true,
      },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "INVENTORY_ADJUSTMENT_POSTED",
        entityType: "InventoryAdjustment",
        entityId: posted.id,
        warehouseId: existing.warehouseId,
        before: { status: "PENDING_APPROVAL" },
        after: {
          status: "POSTED",
          approvedById: actor.userId,
          itemCount: existing.items.length,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return posted;
  });
}

export async function rejectAdjustment(
  actor: AuthenticatedActor,
  id: string,
  rawInput: RejectAdjustmentInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = rejectAdjustmentSchema.parse(rawInput);
  assertAuthorized(actor, { permission: "inventory.adjustment:approve" });

  return db.$transaction(async (tx) => {
    await lockAdjustmentRow(tx, id);

    const existing = await tx.inventoryAdjustment.findUnique({
      where: { id },
      select: {
        id: true,
        code: true,
        warehouseId: true,
        status: true,
        requestedById: true,
        stockCount: {
          select: {
            createdById: true,
            countedById: true,
            items: { select: { countedById: true, recountedById: true } },
          },
        },
      },
    });

    if (!existing) {
      throw notFoundError("Permintaan penyesuaian stok tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, existing.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang penyesuaian ini.");
    }
    if (existing.status !== "PENDING_APPROVAL") {
      throw validationError(
        "Hanya penyesuaian berstatus PENDING_APPROVAL yang dapat ditolak.",
      );
    }

    assertAdjustmentSeparationOfDuties(actor.userId, existing);

    const updated = await tx.inventoryAdjustment.update({
      where: { id: existing.id },
      data: {
        status: "REJECTED",
        rejectionReason: input.rejectionReason,
        rejectedById: actor.userId,
        rejectedAt: new Date(),
      },
      select: {
        id: true,
        code: true,
        status: true,
        rejectionReason: true,
      },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "INVENTORY_ADJUSTMENT_REJECTED",
        entityType: "InventoryAdjustment",
        entityId: updated.id,
        warehouseId: existing.warehouseId,
        before: { status: "PENDING_APPROVAL" },
        after: { status: "REJECTED", rejectionReason: input.rejectionReason },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return updated;
  });
}

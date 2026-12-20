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
  transferInventory,
} from "@/server/modules/inventory/inventory.service";
import { writeAuditLog } from "@/server/security/audit";
import {
  assertAnyPermission,
  assertAuthorized,
  hasPermission,
  hasWarehouseAccess,
  resolveAllowedWarehouseIds,
  type AuthenticatedActor,
} from "@/server/security/rbac";
import {
  createTransferSchema,
  type CreateTransferInput,
  type ListTransfersQuery,
} from "./inventory-control.schema";


function assertCanReadTransfers(actor: AuthenticatedActor) {
  assertAnyPermission(actor, ["inventory:read", "transfer:execute"], "Anda tidak memiliki izin untuk melihat transfer stok.");
}

async function lockTransferRow(tx: Prisma.TransactionClient, id: string) {
  if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "internal_transfers" WHERE "id" = ${id} FOR UPDATE
    `;
  }
}

export async function listTransfers(
  actor: AuthenticatedActor,
  query: Partial<ListTransfersQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadTransfers(actor);

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );
  const { page, pageSize } = normalizePagination(query);

  if (allowedWarehouseIds.length === 0) {
    return {
      transfers: [],
      pagination: buildPaginationMeta(page, pageSize, 0),
    };
  }

  const where: Prisma.InternalTransferWhereInput = {
    fromWarehouseId: { in: allowedWarehouseIds },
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
    db.internalTransfer.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        fromWarehouse: { select: { id: true, code: true, name: true } },
        toWarehouse: { select: { id: true, code: true, name: true } },
        createdBy: { select: { id: true, employeeCode: true, fullName: true } },
        completedBy: { select: { id: true, employeeCode: true, fullName: true } },
        _count: { select: { items: true } },
      },
    }),
    db.internalTransfer.count({ where }),
  ]);

  return {
    transfers: rows.map((row) => ({
      id: row.id,
      code: row.code,
      scope: row.scope,
      status: row.status,
      notes: row.notes,
      fromWarehouse: row.fromWarehouse,
      toWarehouse: row.toWarehouse,
      createdBy: row.createdBy,
      completedBy: row.completedBy,
      completedAt: row.completedAt,
      itemCount: row._count.items,
      createdAt: row.createdAt,
    })),
    pagination: buildPaginationMeta(page, pageSize, total),
  };
}

export async function getTransferById(
  actor: AuthenticatedActor,
  id: string,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadTransfers(actor);

  const row = await db.internalTransfer.findUnique({
    where: { id },
    include: {
      fromWarehouse: { select: { id: true, code: true, name: true } },
      toWarehouse: { select: { id: true, code: true, name: true } },
      createdBy: { select: { id: true, employeeCode: true, fullName: true } },
      completedBy: { select: { id: true, employeeCode: true, fullName: true } },
      items: {
        orderBy: { createdAt: "asc" },
        include: {
          product: { select: { id: true, sku: true, name: true, baseUom: true } },
          fromLocation: { select: { id: true, code: true, name: true, type: true } },
          toLocation: { select: { id: true, code: true, name: true, type: true } },
        },
      },
    },
  });

  if (!row) {
    throw notFoundError("Transfer stok tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, row.fromWarehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang transfer ini.");
  }

  return {
    id: row.id,
    code: row.code,
    scope: row.scope,
    status: row.status,
    notes: row.notes,
    fromWarehouse: row.fromWarehouse,
    toWarehouse: row.toWarehouse,
    createdBy: row.createdBy,
    completedBy: row.completedBy,
    completedAt: row.completedAt,
    cancelledAt: row.cancelledAt,
    createdAt: row.createdAt,
    items: row.items.map((it) => ({
      id: it.id,
      product: it.product,
      fromLocation: it.fromLocation,
      toLocation: it.toLocation,
      fromStatus: it.fromStatus,
      toStatus: it.toStatus,
      qtyBase: decimalToNumber(it.qtyBase),
      notes: it.notes,
    })),
  };
}

/**
 * Creates a DRAFT internal bin-to-bin transfer or stock status disposition
 * (e.g., QUARANTINE -> AVAILABLE or AVAILABLE -> DAMAGED).
 * Does not move stock until confirmed.
 */
export async function createTransfer(
  actor: AuthenticatedActor,
  rawInput: CreateTransferInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = createTransferSchema.parse(rawInput);
  assertAuthorized(actor, {
    permission: "transfer:execute",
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
  const locationIds = Array.from(
    new Set(input.items.flatMap((i) => [i.fromLocationId, i.toLocationId])),
  );

  const [products, locations, balances] = await Promise.all([
    db.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, sku: true, baseUom: true, isActive: true },
    }),
    db.location.findMany({
      where: { id: { in: locationIds }, warehouseId: warehouse.id, isActive: true },
      select: { id: true, code: true },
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

  // Track cumulative requested qty per source bucket so duplicate lines cannot bypass checks
  const requestedBySourceKey = new Map<string, number>();

  const resolvedItems = input.items.map((item) => {
    const product = productMap.get(item.productId);
    if (!product || !product.isActive) {
      throw validationError(
        "Produk pada baris transfer tidak ditemukan atau tidak aktif.",
      );
    }
    const fromLoc = locationMap.get(item.fromLocationId);
    const toLoc = locationMap.get(item.toLocationId);
    if (!fromLoc || !toLoc) {
      throw validationError(
        "Lokasi asal atau tujuan tidak ditemukan atau tidak aktif pada gudang ini.",
      );
    }
    if (
      item.fromLocationId === item.toLocationId &&
      item.fromStatus === item.toStatus
    ) {
      throw validationError(
        `Lokasi dan status tujuan tidak boleh sama dengan asal untuk ${product.sku}.`,
      );
    }
    const qtyBase = roundQty(item.qtyBase);
    assertValidQtyForUom(qtyBase, product.baseUom, "Jumlah transfer");

    const sourceKey = `${item.fromLocationId}:${item.productId}:${item.fromStatus}`;
    const bal = balanceMap.get(sourceKey);
    const transferableQty = bal
      ? item.fromStatus === "AVAILABLE"
        ? roundQty(Math.max(0, bal.qtyOnHand - bal.qtyReserved))
        : bal.qtyOnHand
      : 0;
    const nextRequested = roundQty(
      (requestedBySourceKey.get(sourceKey) ?? 0) + qtyBase,
    );
    if (nextRequested > transferableQty) {
      throw validationError(
        `Stok ${product.sku} di lokasi ${fromLoc.code} (${item.fromStatus}) tidak mencukupi untuk transfer (diminta: ${nextRequested}, tersedia: ${transferableQty} ${product.baseUom}).`,
      );
    }
    requestedBySourceKey.set(sourceKey, nextRequested);

    return {
      productId: item.productId,
      fromLocationId: item.fromLocationId,
      toLocationId: item.toLocationId,
      fromStatus: item.fromStatus,
      toStatus: item.toStatus,
      qtyBase,
      notes: item.notes || null,
    };
  });

  return db.$transaction(async (tx) => {
    const seq = await nextDocumentCode(
      {
        warehouseId: warehouse.id,
        warehouseCode: warehouse.code,
        prefix: "TRF",
        timeZone: warehouse.timezone,
      },
      tx,
    );

    const created = await tx.internalTransfer.create({
      data: {
        code: seq.code,
        scope: "INTERNAL_BIN",
        fromWarehouseId: warehouse.id,
        toWarehouseId: warehouse.id,
        status: "DRAFT",
        notes: input.notes || null,
        createdById: actor.userId,
        items: { create: resolvedItems },
      },
      select: { id: true, code: true, status: true, fromWarehouseId: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "INTERNAL_TRANSFER_CREATED",
        entityType: "InternalTransfer",
        entityId: created.id,
        warehouseId: warehouse.id,
        after: { code: created.code, itemCount: resolvedItems.length },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return created;
  });
}

/**
 * Confirms a DRAFT internal transfer, atomically posting paired TRANSFER or
 * STATUS_CHANGE inventory ledger movements under row-level locks.
 */
export async function confirmTransfer(
  actor: AuthenticatedActor,
  id: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const canExecute = hasPermission(actor, "transfer:execute");
  const canApproveStatusChange =
    hasPermission(actor, "discrepancy:approve") ||
    hasPermission(actor, "inventory.adjustment:approve");

  if (!canExecute && !canApproveStatusChange) {
    throw forbiddenError(
      "Anda tidak memiliki izin untuk mengonfirmasi transfer stok.",
    );
  }

  return db.$transaction(async (tx) => {
    await lockTransferRow(tx, id);

    const transfer = await tx.internalTransfer.findUnique({
      where: { id },
      include: { items: true },
    });

    if (!transfer) {
      throw notFoundError("Transfer stok tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, transfer.fromWarehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang transfer ini.");
    }
    if (transfer.status !== "DRAFT") {
      throw validationError(
        "Hanya transfer berstatus DRAFT yang dapat dikonfirmasi.",
      );
    }

    const hasStatusChange = transfer.items.some(
      (i) => i.fromStatus !== i.toStatus,
    );
    if (hasStatusChange) {
      if (!canApproveStatusChange) {
        throw forbiddenError(
          "Perubahan status stok (karantina/rusak) memerlukan izin persetujuan manajer.",
        );
      }
    } else if (!canExecute) {
      throw forbiddenError(
        "Anda tidak memiliki izin untuk melaksanakan transfer stok internal.",
      );
    }

    for (const item of transfer.items) {
      if (
        item.fromStatus === "STAGED" ||
        item.fromStatus === "IN_TRANSIT" ||
        item.toStatus === "STAGED" ||
        item.toStatus === "IN_TRANSIT"
      ) {
        throw validationError(
          "Stok berstatus STAGED atau IN_TRANSIT tidak dapat dipindahkan melalui transfer manual.",
        );
      }
    }

    for (const item of transfer.items) {
      const movementType =
        item.fromLocationId === item.toLocationId ? "STATUS_CHANGE" : "TRANSFER";

      await transferInventory(
        {
          warehouseId: transfer.fromWarehouseId,
          fromLocationId: item.fromLocationId,
          toLocationId: item.toLocationId,
          productId: item.productId,
          fromStatus: item.fromStatus,
          toStatus: item.toStatus,
          qty: decimalToNumber(item.qtyBase),
          movementType,
          referenceType: "INTERNAL_TRANSFER",
          referenceId: transfer.id,
          referenceCode: transfer.code,
          idempotencyKey: `trf:${transfer.id}:${item.id}`,
          reason: transfer.notes ?? `Transfer internal ${transfer.code}`,
          actorId: actor.userId,
        },
        tx,
      );
    }

    const completed = await tx.internalTransfer.update({
      where: { id: transfer.id },
      data: {
        status: "COMPLETED",
        completedById: actor.userId,
        completedAt: new Date(),
      },
      select: { id: true, code: true, status: true, completedAt: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "INTERNAL_TRANSFER_COMPLETED",
        entityType: "InternalTransfer",
        entityId: completed.id,
        warehouseId: transfer.fromWarehouseId,
        before: { status: "DRAFT" },
        after: { status: "COMPLETED", itemCount: transfer.items.length },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return completed;
  });
}

export async function cancelTransfer(
  actor: AuthenticatedActor,
  id: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const canExecute = hasPermission(actor, "transfer:execute");
  const canApproveStatusChange =
    hasPermission(actor, "discrepancy:approve") ||
    hasPermission(actor, "inventory.adjustment:approve");
  if (!canExecute && !canApproveStatusChange) {
    throw forbiddenError("Anda tidak memiliki izin untuk membatalkan transfer stok.");
  }

  return db.$transaction(async (tx) => {
    await lockTransferRow(tx, id);
    const transfer = await tx.internalTransfer.findUnique({
      where: { id },
      select: {
        id: true,
        code: true,
        fromWarehouseId: true,
        status: true,
        items: { select: { fromStatus: true, toStatus: true } },
      },
    });
    if (!transfer) {
      throw notFoundError("Transfer stok tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, transfer.fromWarehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang transfer ini.");
    }
    const hasStatusChange = (transfer.items ?? []).some(
      (i) => i.fromStatus !== i.toStatus,
    );
    if (!canExecute && !hasStatusChange) {
      throw forbiddenError(
        "Anda tidak memiliki izin untuk membatalkan transfer lokasi standar.",
      );
    }
    if (transfer.status !== "DRAFT") {
      throw validationError(
        "Hanya transfer berstatus DRAFT yang dapat dibatalkan.",
      );
    }

    const cancelled = await tx.internalTransfer.update({
      where: { id: transfer.id },
      data: { status: "CANCELLED", cancelledAt: new Date() },
      select: { id: true, code: true, status: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "INTERNAL_TRANSFER_CANCELLED",
        entityType: "InternalTransfer",
        entityId: cancelled.id,
        warehouseId: transfer.fromWarehouseId,
        before: { status: "DRAFT" },
        after: { status: "CANCELLED" },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return cancelled;
  });
}

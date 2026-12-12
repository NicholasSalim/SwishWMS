import type { Prisma, PrismaClient } from "@prisma/client";
import {
  forbiddenError,
  notFoundError,
  validationError,
} from "@/lib/errors";
import { assertValidQtyForUom } from "@/lib/uom";
import { prisma as defaultPrisma } from "@/server/db/prisma";
import type { RequestMeta } from "@/server/http/route";
import { nextDocumentCode } from "@/server/modules/documents/sequence.service";
import {
  decimalToNumber,
  roundQty,
} from "@/server/modules/inventory/inventory.service";
import { writeAuditLog } from "@/server/security/audit";
import {
  assertAuthorized,
  assertSeparationOfDuties,
  hasPermission,
  hasWarehouseAccess,
  type AuthenticatedActor,
} from "@/server/security/rbac";
import {
  createPurchaseOrderSchema,
  updatePurchaseOrderSchema,
  type CreatePurchaseOrderInput,
  type ListPurchaseOrdersQuery,
  type PoItemInput,
  type UpdatePurchaseOrderInput,
} from "./inbound.schema";

function resolveAllowedWarehouseIds(
  actor: AuthenticatedActor,
  requestedWarehouseId?: string,
): string[] {
  if (requestedWarehouseId) {
    if (!hasWarehouseAccess(actor, requestedWarehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang yang dipilih.");
    }
    return [requestedWarehouseId];
  }
  return Array.from(actor.warehouseIds);
}

async function resolvePoItemsWithBaseQty(
  items: readonly PoItemInput[],
  db: PrismaClient | Prisma.TransactionClient,
) {
  const productIds = Array.from(new Set(items.map((i) => i.productId)));
  if (productIds.length !== items.length) {
    throw validationError(
      "Produk yang sama tidak boleh muncul lebih dari satu kali pada satu Purchase Order.",
    );
  }
  const products = await db.product.findMany({
    where: { id: { in: productIds } },
    select: {
      id: true,
      sku: true,
      name: true,
      baseUom: true,
      isActive: true,
      uomConversions: {
        select: { uomCode: true, conversionFactor: true },
      },
    },
  });
  const productMap = new Map(products.map((p) => [p.id, p]));

  return items.map((item) => {
    const product = productMap.get(item.productId);
    if (!product) {
      throw validationError("Produk pada baris Purchase Order tidak ditemukan.");
    }
    if (!product.isActive) {
      throw validationError(
        `Produk ${product.sku} tidak aktif dan tidak dapat dipesan.`,
      );
    }

    const uomCode = item.uomCode.trim().toUpperCase();
    let factor = 1;
    if (uomCode !== product.baseUom.toUpperCase()) {
      const conv = product.uomConversions.find(
        (c) => c.uomCode.toUpperCase() === uomCode,
      );
      if (!conv) {
        throw validationError(
          `Satuan ${uomCode} tidak terdaftar untuk produk ${product.sku} (satuan dasar: ${product.baseUom}).`,
        );
      }
      factor = decimalToNumber(conv.conversionFactor);
    }

    const orderedQty = roundQty(item.orderedQty);
    assertValidQtyForUom(orderedQty, uomCode, "Jumlah pesanan");
    const orderedBaseQty = roundQty(orderedQty * factor);
    assertValidQtyForUom(
      orderedBaseQty,
      product.baseUom,
      "Jumlah pesanan (satuan dasar)",
    );

    return {
      productId: product.id,
      uomCode,
      orderedQty,
      orderedBaseQty,
      unitPrice: item.unitPrice ?? null,
      notes: item.notes ?? null,
    };
  });
}

export async function listPurchaseOrders(
  actor: AuthenticatedActor,
  query: Partial<ListPurchaseOrdersQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "po:read" });

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));

  if (allowedWarehouseIds.length === 0) {
    return {
      purchaseOrders: [],
      pagination: { page, pageSize, total: 0, totalPages: 1 },
    };
  }

  const where: Prisma.PurchaseOrderWhereInput = {
    warehouseId: { in: allowedWarehouseIds },
    ...(query.supplierId ? { supplierId: query.supplierId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { code: { contains: query.search, mode: "insensitive" } },
            { supplier: { code: { contains: query.search, mode: "insensitive" } } },
            { supplier: { name: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.purchaseOrder.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        supplier: { select: { id: true, code: true, name: true } },
        createdBy: { select: { id: true, employeeCode: true, fullName: true } },
        approvedBy: { select: { id: true, employeeCode: true, fullName: true } },
        _count: { select: { items: true, deliveries: true } },
      },
    }),
    db.purchaseOrder.count({ where }),
  ]);

  return {
    purchaseOrders: rows.map((row) => ({
      id: row.id,
      code: row.code,
      warehouse: row.warehouse,
      supplier: row.supplier,
      status: row.status,
      expectedDate: row.expectedDate,
      notes: row.notes,
      createdBy: row.createdBy,
      approvedBy: row.approvedBy,
      approvedAt: row.approvedAt,
      cancelledAt: row.cancelledAt,
      itemsCount: row._count.items,
      deliveriesCount: row._count.deliveries,
      createdAt: row.createdAt,
    })),
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

export async function getPurchaseOrderById(
  actor: AuthenticatedActor,
  id: string,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "po:read" });

  const po = await db.purchaseOrder.findUnique({
    where: { id },
    include: {
      warehouse: { select: { id: true, code: true, name: true } },
      supplier: { select: { id: true, code: true, name: true, email: true, phone: true } },
      createdBy: { select: { id: true, employeeCode: true, fullName: true } },
      approvedBy: { select: { id: true, employeeCode: true, fullName: true } },
      items: {
        orderBy: { createdAt: "asc" },
        include: {
          product: {
            select: { id: true, sku: true, name: true, baseUom: true },
          },
        },
      },
      deliveries: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          code: true,
          supplierDeliveryNote: true,
          carrierName: true,
          vehicleNumber: true,
          status: true,
          arrivedAt: true,
          createdAt: true,
        },
      },
    },
  });

  if (!po) {
    throw notFoundError("Purchase Order tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, po.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang Purchase Order ini.");
  }

  return {
    id: po.id,
    code: po.code,
    warehouse: po.warehouse,
    supplier: po.supplier,
    status: po.status,
    expectedDate: po.expectedDate,
    notes: po.notes,
    createdBy: po.createdBy,
    approvedBy: po.approvedBy,
    approvedAt: po.approvedAt,
    cancelledAt: po.cancelledAt,
    createdAt: po.createdAt,
    items: po.items.map((item) => {
      const orderedQty = decimalToNumber(item.orderedQty);
      const orderedBaseQty = decimalToNumber(item.orderedBaseQty);
      const receivedBaseQty = decimalToNumber(item.receivedBaseQty);
      return {
        id: item.id,
        product: item.product,
        uomCode: item.uomCode,
        orderedQty,
        orderedBaseQty,
        receivedBaseQty,
        remainingBaseQty: roundQty(Math.max(0, orderedBaseQty - receivedBaseQty)),
        unitPrice: item.unitPrice !== null ? decimalToNumber(item.unitPrice) : null,
        notes: item.notes,
      };
    }),
    deliveries: po.deliveries,
  };
}

export async function createPurchaseOrder(
  actor: AuthenticatedActor,
  rawInput: CreatePurchaseOrderInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = createPurchaseOrderSchema.parse(rawInput);
  assertAuthorized(actor, {
    permission: "po:manage",
    warehouseId: input.warehouseId,
  });

  const [warehouse, supplier] = await Promise.all([
    db.warehouse.findUnique({
      where: { id: input.warehouseId },
      select: { id: true, code: true, timezone: true, isActive: true },
    }),
    db.supplier.findUnique({
      where: { id: input.supplierId },
      select: { id: true, code: true, name: true, isActive: true },
    }),
  ]);

  if (!warehouse || !warehouse.isActive) {
    throw validationError("Gudang tidak ditemukan atau tidak aktif.");
  }
  if (!supplier || !supplier.isActive) {
    throw validationError("Pemasok tidak ditemukan atau tidak aktif.");
  }

  const resolvedItems = await resolvePoItemsWithBaseQty(input.items, db);

  const created = await db.$transaction(async (tx) => {
    const seq = await nextDocumentCode(
      {
        warehouseId: warehouse.id,
        warehouseCode: warehouse.code,
        prefix: "PO",
        timeZone: warehouse.timezone,
      },
      tx,
    );

    const po = await tx.purchaseOrder.create({
      data: {
        code: seq.code,
        warehouseId: warehouse.id,
        supplierId: supplier.id,
        status: "DRAFT",
        expectedDate: input.expectedDate ?? null,
        notes: input.notes ?? null,
        createdById: actor.userId,
        items: {
          create: resolvedItems,
        },
      },
      select: { id: true, code: true, status: true, warehouseId: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "PURCHASE_ORDER_CREATED",
        entityType: "PurchaseOrder",
        entityId: po.id,
        warehouseId: warehouse.id,
        after: {
          code: po.code,
          supplierId: supplier.id,
          itemsCount: resolvedItems.length,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return po;
  });

  return created;
}

export async function updatePurchaseOrder(
  actor: AuthenticatedActor,
  id: string,
  rawInput: UpdatePurchaseOrderInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = updatePurchaseOrderSchema.parse(rawInput);
  assertAuthorized(actor, { permission: "po:manage" });

  const existing = await db.purchaseOrder.findUnique({
    where: { id },
    select: {
      id: true,
      code: true,
      warehouseId: true,
      supplierId: true,
      status: true,
      expectedDate: true,
      notes: true,
    },
  });

  if (!existing) {
    throw notFoundError("Purchase Order tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, existing.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang Purchase Order ini.");
  }
  if (existing.status !== "DRAFT") {
    throw validationError(
      "Hanya Purchase Order berstatus DRAFT yang dapat diubah.",
    );
  }

  if (input.supplierId) {
    const supplier = await db.supplier.findUnique({
      where: { id: input.supplierId },
      select: { id: true, isActive: true },
    });
    if (!supplier || !supplier.isActive) {
      throw validationError("Pemasok tidak ditemukan atau tidak aktif.");
    }
  }

  const resolvedItems = input.items
    ? await resolvePoItemsWithBaseQty(input.items, db)
    : null;

  const updated = await db.$transaction(async (tx) => {
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "purchase_orders" WHERE "id" = ${id} FOR UPDATE
      `;
    }
    if (
      "purchaseOrder" in tx &&
      tx.purchaseOrder &&
      typeof tx.purchaseOrder.findUnique === "function"
    ) {
      const fresh = await tx.purchaseOrder.findUnique({
        where: { id },
        select: { status: true },
      });
      if (!fresh || fresh.status !== "DRAFT") {
        throw validationError(
          "Hanya Purchase Order berstatus DRAFT yang dapat diubah.",
        );
      }
    }

    if (resolvedItems) {
      await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: id } });
    }

    const po = await tx.purchaseOrder.update({
      where: { id },
      data: {
        // Track the last editor of a DRAFT PO as the preparer for SoD enforcement
        // (full creator/editor history is preserved in audit_logs).
        createdById: actor.userId,
        ...(input.supplierId ? { supplierId: input.supplierId } : {}),
        ...(input.expectedDate !== undefined
          ? { expectedDate: input.expectedDate }
          : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        ...(resolvedItems ? { items: { create: resolvedItems } } : {}),
      },
      select: { id: true, code: true, status: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "PURCHASE_ORDER_UPDATED",
        entityType: "PurchaseOrder",
        entityId: po.id,
        warehouseId: existing.warehouseId,
        before: {
          supplierId: existing.supplierId,
          expectedDate: existing.expectedDate,
          notes: existing.notes,
        },
        after: {
          supplierId: input.supplierId ?? existing.supplierId,
          expectedDate:
            input.expectedDate !== undefined
              ? input.expectedDate
              : existing.expectedDate,
          notes: input.notes !== undefined ? input.notes : existing.notes,
          itemsReplaced: resolvedItems !== null,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return po;
  });

  return updated;
}

export async function approvePurchaseOrder(
  actor: AuthenticatedActor,
  id: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "po:approve" });

  const existing = await db.purchaseOrder.findUnique({
    where: { id },
    include: { _count: { select: { items: true } } },
  });

  if (!existing) {
    throw notFoundError("Purchase Order tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, existing.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang Purchase Order ini.");
  }
  if (existing.status !== "DRAFT") {
    throw validationError(
      "Hanya Purchase Order berstatus DRAFT yang dapat disetujui.",
    );
  }
  assertSeparationOfDuties(actor.userId, existing.createdById, "Purchase Order");
  if (existing._count.items === 0) {
    throw validationError(
      "Purchase Order tanpa baris produk tidak dapat disetujui.",
    );
  }

  const approved = await db.$transaction(async (tx) => {
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "purchase_orders" WHERE "id" = ${id} FOR UPDATE
      `;
    }
    if (
      "purchaseOrder" in tx &&
      tx.purchaseOrder &&
      typeof tx.purchaseOrder.findUnique === "function"
    ) {
      const fresh = await tx.purchaseOrder.findUnique({
        where: { id },
        select: { status: true, createdById: true },
      });
      if (!fresh || fresh.status !== "DRAFT") {
        throw validationError(
          "Hanya Purchase Order berstatus DRAFT yang dapat disetujui.",
        );
      }
      if (fresh.createdById) {
        assertSeparationOfDuties(actor.userId, fresh.createdById, "Purchase Order");
      }
    }

    const po = await tx.purchaseOrder.update({
      where: { id },
      data: {
        status: "APPROVED",
        approvedById: actor.userId,
        approvedAt: new Date(),
      },
      select: { id: true, code: true, status: true, approvedAt: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "PURCHASE_ORDER_APPROVED",
        entityType: "PurchaseOrder",
        entityId: po.id,
        warehouseId: existing.warehouseId,
        before: { status: existing.status },
        after: { status: po.status, approvedById: actor.userId },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return po;
  });

  return approved;
}

export async function cancelPurchaseOrder(
  actor: AuthenticatedActor,
  id: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  if (
    !hasPermission(actor, "po:manage") &&
    !hasPermission(actor, "po:approve")
  ) {
    throw forbiddenError(
      "Anda tidak memiliki izin untuk membatalkan Purchase Order.",
    );
  }

  const existing = await db.purchaseOrder.findUnique({
    where: { id },
    include: {
      deliveries: {
        where: { status: { not: "CANCELLED" } },
        select: { id: true },
      },
    },
  });

  if (!existing) {
    throw notFoundError("Purchase Order tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, existing.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang Purchase Order ini.");
  }
  if (existing.status !== "DRAFT" && existing.status !== "APPROVED") {
    throw validationError(
      "Purchase Order yang sudah diterima sebagian/penuh atau dibatalkan tidak dapat dibatalkan.",
    );
  }
  if (existing.status === "APPROVED" && !hasPermission(actor, "po:approve")) {
    throw forbiddenError(
      "Hanya pengguna dengan izin persetujuan PO yang dapat membatalkan PO berstatus APPROVED.",
    );
  }
  if (existing.deliveries.length > 0) {
    throw validationError(
      "Purchase Order tidak dapat dibatalkan karena sudah memiliki kedatangan barang aktif.",
    );
  }

  const cancelled = await db.$transaction(async (tx) => {
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "purchase_orders" WHERE "id" = ${id} FOR UPDATE
      `;
    }
    if (
      "purchaseOrder" in tx &&
      tx.purchaseOrder &&
      typeof tx.purchaseOrder.findUnique === "function"
    ) {
      const fresh = await tx.purchaseOrder.findUnique({
        where: { id },
        select: {
          status: true,
          deliveries: {
            where: { status: { not: "CANCELLED" } },
            select: { id: true },
            take: 1,
          },
        },
      });
      if (
        !fresh ||
        (fresh.status !== "DRAFT" && fresh.status !== "APPROVED")
      ) {
        throw validationError(
          "Purchase Order yang sudah diterima sebagian/penuh atau dibatalkan tidak dapat dibatalkan.",
        );
      }
      if (fresh.status === "APPROVED" && !hasPermission(actor, "po:approve")) {
        throw forbiddenError(
          "Hanya pengguna dengan izin persetujuan PO yang dapat membatalkan PO berstatus APPROVED.",
        );
      }
      if (fresh.deliveries.length > 0) {
        throw validationError(
          "Purchase Order tidak dapat dibatalkan karena sudah memiliki kedatangan barang aktif.",
        );
      }
    }

    const po = await tx.purchaseOrder.update({
      where: { id },
      data: {
        status: "CANCELLED",
        cancelledAt: new Date(),
      },
      select: { id: true, code: true, status: true, cancelledAt: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "PURCHASE_ORDER_CANCELLED",
        entityType: "PurchaseOrder",
        entityId: po.id,
        warehouseId: existing.warehouseId,
        before: { status: existing.status },
        after: { status: po.status },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return po;
  });

  return cancelled;
}

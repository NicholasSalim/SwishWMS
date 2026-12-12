import type { Prisma, PrismaClient } from "@prisma/client";
import {
  forbiddenError,
  notFoundError,
  validationError,
} from "@/lib/errors";
import { prisma as defaultPrisma } from "@/server/db/prisma";
import type { RequestMeta } from "@/server/http/route";
import { nextDocumentCode } from "@/server/modules/documents/sequence.service";
import { decimalToNumber } from "@/server/modules/inventory/inventory.service";
import { writeAuditLog } from "@/server/security/audit";
import {
  assertAuthorized,
  hasPermission,
  hasWarehouseAccess,
  type AuthenticatedActor,
} from "@/server/security/rbac";
import {
  createInboundDeliverySchema,
  updateInboundDeliverySchema,
  type CreateInboundDeliveryInput,
  type ListInboundDeliveriesQuery,
  type UpdateInboundDeliveryInput,
} from "./inbound.schema";

function assertCanReadDeliveries(actor: AuthenticatedActor): void {
  if (
    !hasPermission(actor, "po:read") &&
    !hasPermission(actor, "inbound_delivery:manage") &&
    !hasPermission(actor, "receiving:execute")
  ) {
    throw forbiddenError(
      "Anda tidak memiliki izin untuk melihat kedatangan barang masuk.",
    );
  }
}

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

export async function listInboundDeliveries(
  actor: AuthenticatedActor,
  query: Partial<ListInboundDeliveriesQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadDeliveries(actor);

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));

  if (allowedWarehouseIds.length === 0) {
    return {
      deliveries: [],
      pagination: { page, pageSize, total: 0, totalPages: 1 },
    };
  }

  const where: Prisma.InboundDeliveryWhereInput = {
    warehouseId: { in: allowedWarehouseIds },
    ...(query.purchaseOrderId
      ? { purchaseOrderId: query.purchaseOrderId }
      : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { code: { contains: query.search, mode: "insensitive" } },
            {
              supplierDeliveryNote: {
                contains: query.search,
                mode: "insensitive",
              },
            },
            {
              carrierName: { contains: query.search, mode: "insensitive" },
            },
            {
              vehicleNumber: { contains: query.search, mode: "insensitive" },
            },
            {
              purchaseOrder: {
                code: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              purchaseOrder: {
                supplier: {
                  name: { contains: query.search, mode: "insensitive" },
                },
              },
            },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.inboundDelivery.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        purchaseOrder: {
          select: {
            id: true,
            code: true,
            status: true,
            supplier: { select: { id: true, code: true, name: true } },
          },
        },
        registeredBy: {
          select: { id: true, employeeCode: true, fullName: true },
        },
      },
    }),
    db.inboundDelivery.count({ where }),
  ]);

  return {
    deliveries: rows.map((row) => ({
      id: row.id,
      code: row.code,
      warehouse: row.warehouse,
      purchaseOrder: row.purchaseOrder,
      supplierDeliveryNote: row.supplierDeliveryNote,
      carrierName: row.carrierName,
      vehicleNumber: row.vehicleNumber,
      status: row.status,
      arrivedAt: row.arrivedAt,
      notes: row.notes,
      registeredBy: row.registeredBy,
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

export async function getInboundDeliveryById(
  actor: AuthenticatedActor,
  id: string,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadDeliveries(actor);

  const delivery = await db.inboundDelivery.findUnique({
    where: { id },
    include: {
      warehouse: { select: { id: true, code: true, name: true } },
      purchaseOrder: {
        select: {
          id: true,
          code: true,
          status: true,
          supplier: { select: { id: true, code: true, name: true } },
        },
      },
      registeredBy: {
        select: { id: true, employeeCode: true, fullName: true },
      },
    },
  });

  if (!delivery) {
    throw notFoundError("Kedatangan barang masuk tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, delivery.warehouseId)) {
    throw forbiddenError(
      "Anda tidak memiliki akses ke gudang kedatangan barang ini.",
    );
  }

  return delivery;
}

export async function createInboundDelivery(
  actor: AuthenticatedActor,
  rawInput: CreateInboundDeliveryInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = createInboundDeliverySchema.parse(rawInput);
  assertAuthorized(actor, { permission: "inbound_delivery:manage" });

  const po = await db.purchaseOrder.findUnique({
    where: { id: input.purchaseOrderId },
    include: {
      warehouse: { select: { id: true, code: true, timezone: true } },
      items: { select: { orderedBaseQty: true, receivedBaseQty: true } },
      deliveries: {
        where: { status: { in: ["SCHEDULED", "ARRIVED", "RECEIVING"] } },
        select: { id: true, code: true, status: true },
        take: 1,
      },
    },
  });

  if (!po) {
    throw notFoundError("Purchase Order tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, po.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang Purchase Order ini.");
  }
  if (po.status !== "APPROVED" && po.status !== "PARTIALLY_RECEIVED") {
    throw validationError(
      "Kedatangan barang hanya dapat didaftarkan untuk Purchase Order berstatus APPROVED atau PARTIALLY_RECEIVED.",
    );
  }
  if (
    Array.isArray(po.items) &&
    po.items.length > 0 &&
    !po.items.some(
      (item) =>
        decimalToNumber(item.orderedBaseQty) >
        decimalToNumber(item.receivedBaseQty),
    )
  ) {
    throw validationError(
      "Semua produk pada Purchase Order ini sudah diterima sepenuhnya.",
    );
  }
  if (po.deliveries && po.deliveries.length > 0) {
    const open = po.deliveries[0]!;
    throw validationError(
      `Purchase Order ini sudah memiliki kedatangan aktif (${open.code}). Selesaikan atau batalkan kedatangan tersebut sebelum mendaftarkan pengiriman berikutnya.`,
    );
  }

  const arrivedAt =
    input.status === "ARRIVED" ? (input.arrivedAt ?? new Date()) : null;

  const created = await db.$transaction(async (tx) => {
    // Lock parent PO row to prevent concurrent duplicate active deliveries (TOCTOU)
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "purchase_orders" WHERE "id" = ${po.id} FOR UPDATE
      `;
    }
    if (
      "purchaseOrder" in tx &&
      tx.purchaseOrder &&
      typeof tx.purchaseOrder.findUnique === "function"
    ) {
      const freshPo = await tx.purchaseOrder.findUnique({
        where: { id: po.id },
        select: {
          status: true,
          deliveries: {
            where: { status: { in: ["SCHEDULED", "ARRIVED", "RECEIVING"] } },
            select: { id: true, code: true },
            take: 1,
          },
        },
      });
      if (
        !freshPo ||
        (freshPo.status !== "APPROVED" &&
          freshPo.status !== "PARTIALLY_RECEIVED")
      ) {
        throw validationError(
          "Kedatangan barang hanya dapat didaftarkan untuk Purchase Order berstatus APPROVED atau PARTIALLY_RECEIVED.",
        );
      }
      if (freshPo.deliveries.length > 0) {
        throw validationError(
          `Purchase Order ini sudah memiliki kedatangan aktif (${freshPo.deliveries[0]!.code}). Selesaikan atau batalkan kedatangan tersebut sebelum mendaftarkan pengiriman berikutnya.`,
        );
      }
    }

    const seq = await nextDocumentCode(
      {
        warehouseId: po.warehouse.id,
        warehouseCode: po.warehouse.code,
        prefix: "INB",
        timeZone: po.warehouse.timezone,
      },
      tx,
    );

    const delivery = await tx.inboundDelivery.create({
      data: {
        code: seq.code,
        warehouseId: po.warehouseId,
        purchaseOrderId: po.id,
        supplierDeliveryNote: input.supplierDeliveryNote ?? null,
        carrierName: input.carrierName ?? null,
        vehicleNumber: input.vehicleNumber ?? null,
        status: input.status,
        arrivedAt,
        notes: input.notes ?? null,
        registeredById: actor.userId,
      },
      select: {
        id: true,
        code: true,
        status: true,
        purchaseOrderId: true,
        warehouseId: true,
      },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "INBOUND_DELIVERY_CREATED",
        entityType: "InboundDelivery",
        entityId: delivery.id,
        warehouseId: po.warehouseId,
        after: {
          code: delivery.code,
          purchaseOrderCode: po.code,
          status: delivery.status,
          supplierDeliveryNote: input.supplierDeliveryNote ?? null,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return delivery;
  });

  return created;
}

export async function updateInboundDelivery(
  actor: AuthenticatedActor,
  id: string,
  rawInput: UpdateInboundDeliveryInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = updateInboundDeliverySchema.parse(rawInput);
  assertAuthorized(actor, { permission: "inbound_delivery:manage" });

  const existing = await db.inboundDelivery.findUnique({
    where: { id },
  });

  if (!existing) {
    throw notFoundError("Kedatangan barang masuk tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, existing.warehouseId)) {
    throw forbiddenError(
      "Anda tidak memiliki akses ke gudang kedatangan barang ini.",
    );
  }
  if (
    existing.status === "RECEIVING" ||
    existing.status === "COMPLETED" ||
    existing.status === "CANCELLED"
  ) {
    throw validationError(
      "Kedatangan yang sedang diterima, selesai, atau dibatalkan tidak dapat diubah.",
    );
  }

  const nextStatus = input.status ?? existing.status;
  if (existing.status === "ARRIVED" && nextStatus === "SCHEDULED") {
    throw validationError(
      "Kedatangan yang sudah tiba (ARRIVED) tidak dapat dikembalikan ke SCHEDULED.",
    );
  }

  const arrivedAt =
    nextStatus === "ARRIVED"
      ? (input.arrivedAt ?? existing.arrivedAt ?? new Date())
      : existing.arrivedAt;

  const updated = await db.$transaction(async (tx) => {
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "inbound_deliveries" WHERE "id" = ${id} FOR UPDATE
      `;
    }
    if (
      "inboundDelivery" in tx &&
      tx.inboundDelivery &&
      typeof tx.inboundDelivery.findUnique === "function"
    ) {
      const fresh = await tx.inboundDelivery.findUnique({
        where: { id },
        select: { status: true },
      });
      if (
        !fresh ||
        fresh.status === "RECEIVING" ||
        fresh.status === "COMPLETED" ||
        fresh.status === "CANCELLED"
      ) {
        throw validationError(
          "Kedatangan yang sedang diterima, selesai, atau dibatalkan tidak dapat diubah.",
        );
      }
      if (fresh.status === "ARRIVED" && nextStatus === "SCHEDULED") {
        throw validationError(
          "Kedatangan yang sudah tiba (ARRIVED) tidak dapat dikembalikan ke SCHEDULED.",
        );
      }
    }

    const delivery = await tx.inboundDelivery.update({
      where: { id },
      data: {
        ...(input.supplierDeliveryNote !== undefined
          ? { supplierDeliveryNote: input.supplierDeliveryNote }
          : {}),
        ...(input.carrierName !== undefined
          ? { carrierName: input.carrierName }
          : {}),
        ...(input.vehicleNumber !== undefined
          ? { vehicleNumber: input.vehicleNumber }
          : {}),
        status: nextStatus,
        arrivedAt,
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
      select: { id: true, code: true, status: true, arrivedAt: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "INBOUND_DELIVERY_UPDATED",
        entityType: "InboundDelivery",
        entityId: delivery.id,
        warehouseId: existing.warehouseId,
        before: {
          status: existing.status,
          supplierDeliveryNote: existing.supplierDeliveryNote,
        },
        after: {
          status: delivery.status,
          supplierDeliveryNote:
            input.supplierDeliveryNote !== undefined
              ? input.supplierDeliveryNote
              : existing.supplierDeliveryNote,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return delivery;
  });

  return updated;
}

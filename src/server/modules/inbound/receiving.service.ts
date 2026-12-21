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
  assertAuthorized,
  assertSeparationOfDuties,
  hasPermission,
  hasWarehouseAccess,
  resolveAllowedWarehouseIds,
  type AuthenticatedActor,
} from "@/server/security/rbac";
import {
  confirmGrnSchema,
  createDiscrepancySchema,
  createReceivingSchema,
  recordReceivingItemSchema,
  resolveDiscrepancySchema,
  reverseGrnSchema,
  type ConfirmGrnInput,
  type CreateDiscrepancyInput,
  type CreateReceivingInput,
  type ListDiscrepanciesQuery,
  type ListReceivingsQuery,
  type RecordReceivingItemInput,
  type ResolveDiscrepancyInput,
  type ReverseGrnInput,
} from "./receiving.schema";

function assertCanReadReceivings(actor: AuthenticatedActor): void {
  if (
    !hasPermission(actor, "receiving:execute") &&
    !hasPermission(actor, "grn:confirm") &&
    !hasPermission(actor, "grn:reverse") &&
    !hasPermission(actor, "po:read") &&
    !hasPermission(actor, "discrepancy:investigate") &&
    !hasPermission(actor, "discrepancy:approve")
  ) {
    throw forbiddenError(
      "Anda tidak memiliki izin untuk melihat data penerimaan barang.",
    );
  }
}

function assertCanReadDiscrepancies(actor: AuthenticatedActor): void {
  if (
    !hasPermission(actor, "discrepancy:create") &&
    !hasPermission(actor, "discrepancy:investigate") &&
    !hasPermission(actor, "discrepancy:approve") &&
    !hasPermission(actor, "receiving:execute") &&
    !hasPermission(actor, "po:read")
  ) {
    throw forbiddenError(
      "Anda tidak memiliki izin untuk melihat data selisih (discrepancy).",
    );
  }
}


export async function listReceivings(
  actor: AuthenticatedActor,
  query: Partial<ListReceivingsQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadReceivings(actor);

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );
  const { page, pageSize } = normalizePagination(query);

  if (allowedWarehouseIds.length === 0) {
    return {
      receivings: [],
      pagination: buildPaginationMeta(page, pageSize, 0),
    };
  }

  const where: Prisma.ReceivingWhereInput = {
    warehouseId: { in: allowedWarehouseIds },
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { code: { contains: query.search, mode: "insensitive" } },
            { grn: { code: { contains: query.search, mode: "insensitive" } } },
            {
              inboundDelivery: {
                code: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              inboundDelivery: {
                purchaseOrder: {
                  code: { contains: query.search, mode: "insensitive" },
                },
              },
            },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.receiving.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        inboundDelivery: {
          select: {
            id: true,
            code: true,
            supplierDeliveryNote: true,
            purchaseOrder: {
              select: {
                id: true,
                code: true,
                supplier: { select: { id: true, code: true, name: true } },
              },
            },
          },
        },
        receivingLocation: { select: { id: true, code: true, name: true } },
        grn: { select: { id: true, code: true, confirmedAt: true } },
        receivedBy: { select: { id: true, employeeCode: true, fullName: true } },
        _count: { select: { items: true, discrepancies: true } },
      },
    }),
    db.receiving.count({ where }),
  ]);

  return {
    receivings: rows.map((row) => ({
      id: row.id,
      code: row.code,
      status: row.status,
      warehouse: row.warehouse,
      inboundDelivery: row.inboundDelivery,
      receivingLocation: row.receivingLocation,
      grn: row.grn,
      receivedBy: row.receivedBy,
      itemsCount: row._count.items,
      discrepanciesCount: row._count.discrepancies,
      confirmedAt: row.confirmedAt,
      createdAt: row.createdAt,
    })),
    pagination: buildPaginationMeta(page, pageSize, total),
  };
}

export async function getReceivingById(
  actor: AuthenticatedActor,
  id: string,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadReceivings(actor);

  const receiving = await db.receiving.findUnique({
    where: { id },
    include: {
      warehouse: { select: { id: true, code: true, name: true } },
      receivingLocation: { select: { id: true, code: true, name: true } },
      quarantineLocation: { select: { id: true, code: true, name: true } },
      receivedBy: { select: { id: true, employeeCode: true, fullName: true } },
      inboundDelivery: {
        select: {
          id: true,
          code: true,
          supplierDeliveryNote: true,
          carrierName: true,
          vehicleNumber: true,
          purchaseOrder: {
            select: {
              id: true,
              code: true,
              status: true,
              supplier: { select: { id: true, code: true, name: true } },
            },
          },
        },
      },
      items: {
        orderBy: { createdAt: "asc" },
        include: {
          product: { select: { id: true, sku: true, name: true, baseUom: true } },
          purchaseOrderItem: {
            select: {
              id: true,
              orderedBaseQty: true,
              receivedBaseQty: true,
            },
          },
        },
      },
      grn: {
        include: {
          confirmedBy: {
            select: { id: true, employeeCode: true, fullName: true },
          },
        },
      },
      discrepancies: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: {
          product: { select: { id: true, sku: true, name: true, baseUom: true } },
          reportedBy: { select: { id: true, employeeCode: true, fullName: true } },
          resolvedBy: { select: { id: true, employeeCode: true, fullName: true } },
        },
      },
    },
  });

  if (!receiving) {
    throw notFoundError("Sesi penerimaan barang tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, receiving.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang penerimaan ini.");
  }

  return {
    id: receiving.id,
    code: receiving.code,
    status: receiving.status,
    notes: receiving.notes,
    confirmedAt: receiving.confirmedAt,
    createdAt: receiving.createdAt,
    warehouse: receiving.warehouse,
    receivingLocation: receiving.receivingLocation,
    quarantineLocation: receiving.quarantineLocation,
    receivedBy: receiving.receivedBy,
    inboundDelivery: receiving.inboundDelivery,
    grn: receiving.grn
      ? {
          id: receiving.grn.id,
          code: receiving.grn.code,
          confirmedAt: receiving.grn.confirmedAt,
          notes: receiving.grn.notes,
          confirmedBy: receiving.grn.confirmedBy,
        }
      : null,
    items: receiving.items.map((item) => ({
      id: item.id,
      purchaseOrderItemId: item.purchaseOrderItemId,
      product: item.product,
      expectedBaseQty: decimalToNumber(item.expectedBaseQty),
      goodBaseQty: decimalToNumber(item.goodBaseQty),
      quarantineBaseQty: decimalToNumber(item.quarantineBaseQty),
      poOrderedBaseQty: decimalToNumber(item.purchaseOrderItem.orderedBaseQty),
      poReceivedBaseQty: decimalToNumber(item.purchaseOrderItem.receivedBaseQty),
      notes: item.notes,
    })),
    discrepancies: receiving.discrepancies.map((d) => ({
      id: d.id,
      type: d.type,
      status: d.status,
      expectedQty: decimalToNumber(d.expectedQty),
      actualQty: decimalToNumber(d.actualQty),
      actualProductName: d.actualProductName,
      description: d.description,
      resolutionNote: d.resolutionNote,
      product: d.product,
      reportedBy: d.reportedBy,
      resolvedBy: d.resolvedBy,
      resolvedAt: d.resolvedAt,
      createdAt: d.createdAt,
    })),
  };
}

export async function createReceiving(
  actor: AuthenticatedActor,
  rawInput: CreateReceivingInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = createReceivingSchema.parse(rawInput);
  assertAuthorized(actor, { permission: "receiving:execute" });

  const delivery = await db.inboundDelivery.findUnique({
    where: { id: input.inboundDeliveryId },
    include: {
      warehouse: { select: { id: true, code: true, timezone: true } },
      purchaseOrder: {
        include: {
          items: {
            select: {
              id: true,
              productId: true,
              orderedBaseQty: true,
              receivedBaseQty: true,
            },
          },
        },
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
  if (delivery.status !== "ARRIVED") {
    throw validationError(
      "Penerimaan fisik hanya dapat dimulai untuk kedatangan berstatus ARRIVED.",
    );
  }

  const rcvLoc = await db.location.findUnique({
    where: { id: input.receivingLocationId },
    select: { id: true, warehouseId: true, type: true, isActive: true },
  });
  if (
    !rcvLoc ||
    rcvLoc.warehouseId !== delivery.warehouseId ||
    !rcvLoc.isActive ||
    rcvLoc.type !== "RECEIVING"
  ) {
    throw validationError(
      "Lokasi penerimaan harus berupa lokasi aktif bertipe RECEIVING di gudang yang sama.",
    );
  }

  let quarantineLocationId: string | null = null;
  if (input.quarantineLocationId) {
    const qrtLoc = await db.location.findUnique({
      where: { id: input.quarantineLocationId },
      select: { id: true, warehouseId: true, type: true, isActive: true },
    });
    if (
      !qrtLoc ||
      qrtLoc.warehouseId !== delivery.warehouseId ||
      !qrtLoc.isActive ||
      qrtLoc.type !== "QUARANTINE"
    ) {
      throw validationError(
        "Lokasi karantina harus berupa lokasi aktif bertipe QUARANTINE di gudang yang sama.",
      );
    }
    quarantineLocationId = qrtLoc.id;
  }

  const created = await db.$transaction(async (tx) => {
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "inbound_deliveries" WHERE "id" = ${delivery.id} FOR UPDATE
      `;
    }

    const currentDelivery = await tx.inboundDelivery.findUnique({
      where: { id: delivery.id },
      select: { status: true },
    });
    if (!currentDelivery || currentDelivery.status !== "ARRIVED") {
      throw validationError(
        "Penerimaan fisik hanya dapat dimulai untuk kedatangan berstatus ARRIVED.",
      );
    }

    const seq = await nextDocumentCode(
      {
        warehouseId: delivery.warehouse.id,
        warehouseCode: delivery.warehouse.code,
        prefix: "RCV",
        timeZone: delivery.warehouse.timezone,
      },
      tx,
    );

    const itemsData = delivery.purchaseOrder.items
      .map((poItem) => {
        const remaining = roundQty(
          Math.max(
            0,
            decimalToNumber(poItem.orderedBaseQty) -
              decimalToNumber(poItem.receivedBaseQty),
          ),
        );
        return {
          purchaseOrderItemId: poItem.id,
          productId: poItem.productId,
          expectedBaseQty: remaining,
          goodBaseQty: 0,
          quarantineBaseQty: 0,
        };
      })
      .filter((line) => line.expectedBaseQty > 0);

    if (itemsData.length === 0) {
      throw validationError(
        "Semua baris pada Purchase Order ini sudah diterima sepenuhnya.",
      );
    }

    const receiving = await tx.receiving.create({
      data: {
        code: seq.code,
        warehouseId: delivery.warehouseId,
        inboundDeliveryId: delivery.id,
        receivingLocationId: rcvLoc.id,
        quarantineLocationId,
        status: "IN_PROGRESS",
        notes: input.notes ?? null,
        receivedById: actor.userId,
        items: { create: itemsData },
      },
      select: { id: true, code: true, status: true, warehouseId: true },
    });

    await tx.inboundDelivery.update({
      where: { id: delivery.id },
      data: { status: "RECEIVING" },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "RECEIVING_STARTED",
        entityType: "Receiving",
        entityId: receiving.id,
        warehouseId: delivery.warehouseId,
        after: {
          code: receiving.code,
          inboundDeliveryCode: delivery.code,
          receivingLocationId: rcvLoc.id,
          quarantineLocationId,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return receiving;
  });

  return created;
}

export async function recordReceivingItem(
  actor: AuthenticatedActor,
  receivingId: string,
  rawInput: RecordReceivingItemInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = recordReceivingItemSchema.parse(rawInput);
  assertAuthorized(actor, { permission: "receiving:execute" });

  const receiving = await db.receiving.findUnique({
    where: { id: receivingId },
    select: {
      id: true,
      code: true,
      warehouseId: true,
      status: true,
      quarantineLocationId: true,
    },
  });

  if (!receiving) {
    throw notFoundError("Sesi penerimaan barang tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, receiving.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang penerimaan ini.");
  }
  if (receiving.status !== "IN_PROGRESS") {
    throw validationError(
      "Jumlah penerimaan hanya dapat diubah saat sesi berstatus IN_PROGRESS.",
    );
  }
  if (input.quarantineBaseQty > 0 && !receiving.quarantineLocationId) {
    throw validationError(
      "Sesi penerimaan ini belum memiliki lokasi karantina (QUARANTINE) untuk barang rusak/karantina.",
    );
  }

  const item = await db.receivingItem.findUnique({
    where: {
      receivingId_purchaseOrderItemId: {
        receivingId,
        purchaseOrderItemId: input.purchaseOrderItemId,
      },
    },
    include: {
      product: { select: { baseUom: true } },
    },
  });

  if (!item) {
    throw notFoundError("Baris produk tidak ditemukan pada sesi penerimaan ini.");
  }

  const baseUom = item.product?.baseUom ?? "PCS";
  assertValidQtyForUom(roundQty(input.goodBaseQty), baseUom, "Jumlah barang baik");
  assertValidQtyForUom(
    roundQty(input.quarantineBaseQty),
    baseUom,
    "Jumlah karantina/rusak",
  );

  const updated = await db.$transaction(async (tx) => {
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "receivings" WHERE "id" = ${receivingId} FOR UPDATE
      `;
    }
    if (
      "receiving" in tx &&
      tx.receiving &&
      typeof tx.receiving.findUnique === "function"
    ) {
      const freshReceiving = await tx.receiving.findUnique({
        where: { id: receivingId },
        select: { status: true },
      });
      if (!freshReceiving || freshReceiving.status !== "IN_PROGRESS") {
        throw validationError(
          "Jumlah penerimaan hanya dapat diubah saat sesi berstatus IN_PROGRESS.",
        );
      }
    }

    const row = await tx.receivingItem.update({
      where: { id: item.id },
      data: {
        goodBaseQty: roundQty(input.goodBaseQty),
        quarantineBaseQty: roundQty(input.quarantineBaseQty),
        notes: input.notes ?? null,
      },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "RECEIVING_ITEM_RECORDED",
        entityType: "ReceivingItem",
        entityId: row.id,
        warehouseId: receiving.warehouseId,
        before: {
          goodBaseQty: decimalToNumber(item.goodBaseQty),
          quarantineBaseQty: decimalToNumber(item.quarantineBaseQty),
        },
        after: {
          goodBaseQty: roundQty(input.goodBaseQty),
          quarantineBaseQty: roundQty(input.quarantineBaseQty),
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return row;
  });

  return {
    id: updated.id,
    goodBaseQty: decimalToNumber(updated.goodBaseQty),
    quarantineBaseQty: decimalToNumber(updated.quarantineBaseQty),
    notes: updated.notes,
  };
}

/**
 * Atomically confirms a Goods Receipt Note (GRN), posts AVAILABLE stock to the
 * RECEIVING location and QUARANTINE stock to the QUARANTINE location via the
 * inventory ledger, updates PO received quantities & status, and marks the
 * InboundDelivery COMPLETED.
 */
export async function confirmGrn(
  actor: AuthenticatedActor,
  receivingId: string,
  rawInput: ConfirmGrnInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = confirmGrnSchema.parse(rawInput ?? {});
  assertAuthorized(actor, { permission: "grn:confirm" });

  return db.$transaction(async (tx) => {
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "receivings" WHERE "id" = ${receivingId} FOR UPDATE
      `;
    }

    const receiving = await tx.receiving.findUnique({
      where: { id: receivingId },
      include: {
        warehouse: { select: { id: true, code: true, timezone: true } },
        inboundDelivery: { select: { id: true, purchaseOrderId: true } },
        items: true,
        grn: true,
        discrepancies: {
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          select: {
            id: true,
            status: true,
            type: true,
            productId: true,
            actualQty: true,
            createdAt: true,
          },
        },
      },
    });

    if (!receiving) {
      throw notFoundError("Sesi penerimaan barang tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, receiving.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang penerimaan ini.");
    }

    // Lock the parent Purchase Order FOR UPDATE before mutating PO received quantities/status
    // so concurrent confirmGrn / reverseGrn on the same PO serialize cleanly.
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "purchase_orders" WHERE "id" = ${receiving.inboundDelivery.purchaseOrderId} FOR UPDATE
      `;
    }

    // Idempotent retry if GRN was already confirmed
    if (receiving.status === "CONFIRMED" && receiving.grn) {
      return {
        grn: receiving.grn,
        duplicated: true as const,
      };
    }

    if (receiving.status !== "IN_PROGRESS") {
      throw validationError(
        "Hanya sesi penerimaan berstatus IN_PROGRESS yang dapat dikonfirmasi menjadi GRN.",
      );
    }

    const openDiscrepancies = receiving.discrepancies.filter(
      (d) => d.status === "OPEN",
    );
    if (openDiscrepancies.length > 0) {
      throw validationError(
        "GRN tidak dapat dikonfirmasi karena masih ada selisih (discrepancy) yang belum diselesaikan/disetujui.",
      );
    }

    const latestByProductType = new Map<
      string,
      { status: string; actualQty: number }
    >();
    for (const d of receiving.discrepancies) {
      const key = `${d.productId}:${d.type}`;
      if (!latestByProductType.has(key)) {
        latestByProductType.set(key, {
          status: d.status,
          actualQty: decimalToNumber(d.actualQty),
        });
      }
    }

    let totalPostedUnits = 0;
    for (const item of receiving.items) {
      const expected = decimalToNumber(item.expectedBaseQty);
      const good = decimalToNumber(item.goodBaseQty);
      const qrt = decimalToNumber(item.quarantineBaseQty);
      const receivedTotal = roundQty(good + qrt);
      if (qrt > 0 && !receiving.quarantineLocationId) {
        throw validationError(
          "Lokasi karantina wajib ditetapkan untuk memposting barang berstatus QUARANTINE.",
        );
      }

      const latestExcess = latestByProductType.get(`${item.productId}:EXCESS`);
      const matchesExpected = Math.abs(receivedTotal - expected) <= 0.000001;
      if (receivedTotal > expected) {
        if (!latestExcess || latestExcess.status !== "APPROVED") {
          throw validationError(
            `Jumlah diterima (${receivedTotal}) melebihi jumlah diharapkan (${expected}). Laporkan dan dapatkan persetujuan selisih EXCESS (kelebihan) terlebih dahulu sebelum konfirmasi GRN.`,
          );
        }
        if (Math.abs(receivedTotal - latestExcess.actualQty) > 0.000001) {
          throw validationError(
            `Jumlah diterima (${receivedTotal}) tidak sesuai dengan jumlah selisih EXCESS yang disetujui manajer (${latestExcess.actualQty}). Sesuaikan jumlah diterima menjadi ${latestExcess.actualQty} atau ajukan laporan selisih baru.`,
          );
        }
      } else if (
        !matchesExpected &&
        latestExcess?.status === "APPROVED" &&
        Math.abs(receivedTotal - latestExcess.actualQty) > 0.000001
      ) {
        throw validationError(
          `Selisih EXCESS telah disetujui manajer sebesar ${latestExcess.actualQty}, namun jumlah diterima saat ini ${receivedTotal}. Sesuaikan jumlah diterima menjadi ${latestExcess.actualQty} atau ajukan laporan selisih baru.`,
        );
      }

      const latestShortage = latestByProductType.get(
        `${item.productId}:SHORTAGE`,
      );
      if (
        !matchesExpected &&
        latestShortage?.status === "APPROVED" &&
        Math.abs(receivedTotal - latestShortage.actualQty) > 0.000001
      ) {
        throw validationError(
          `Jumlah diterima (${receivedTotal}) tidak sesuai dengan jumlah selisih SHORTAGE yang disetujui manajer (${latestShortage.actualQty}). Sesuaikan jumlah diterima menjadi ${latestShortage.actualQty} atau ajukan laporan selisih baru.`,
        );
      }
      if (
        latestShortage?.status === "REJECTED" &&
        receivedTotal < expected
      ) {
        throw validationError(
          "Laporan selisih SHORTAGE untuk produk ini ditolak oleh manajer. Hitung ulang dan lengkapi jumlah diterima sesuai harapan, atau ajukan laporan selisih baru yang disetujui sebelum konfirmasi GRN.",
        );
      }

      const latestDamaged = latestByProductType.get(
        `${item.productId}:DAMAGED`,
      );
      if (
        latestDamaged?.status === "APPROVED" &&
        Math.abs(qrt - latestDamaged.actualQty) > 0.000001
      ) {
        throw validationError(
          `Jumlah karantina/rusak (${qrt}) tidak sesuai dengan jumlah selisih DAMAGED yang disetujui manajer (${latestDamaged.actualQty}). Sesuaikan jumlah karantina menjadi ${latestDamaged.actualQty} atau ajukan laporan selisih baru.`,
        );
      }
      if (latestDamaged?.status === "REJECTED" && qrt > 0) {
        throw validationError(
          "Laporan selisih DAMAGED untuk produk ini ditolak oleh manajer. Koreksi jumlah karantina menjadi 0 atau ajukan laporan selisih baru yang disetujui sebelum konfirmasi GRN.",
        );
      }

      const latestWrongItem = latestByProductType.get(
        `${item.productId}:WRONG_ITEM`,
      );
      if (latestWrongItem?.status === "REJECTED" && receivedTotal > 0) {
        throw validationError(
          "Laporan selisih WRONG_ITEM untuk produk ini ditolak oleh manajer. Koreksi jumlah diterima menjadi 0 atau ajukan laporan selisih baru yang disetujui sebelum konfirmasi GRN.",
        );
      }
      totalPostedUnits = roundQty(totalPostedUnits + receivedTotal);
    }

    if (totalPostedUnits <= 0) {
      throw validationError(
        "Minimal satu produk harus memiliki jumlah diterima lebih besar dari nol sebelum konfirmasi GRN.",
      );
    }

    const seq = await nextDocumentCode(
      {
        warehouseId: receiving.warehouse.id,
        warehouseCode: receiving.warehouse.code,
        prefix: "GRN",
        timeZone: receiving.warehouse.timezone,
      },
      tx,
    );

    const grn = await tx.goodsReceiptNote.create({
      data: {
        code: seq.code,
        warehouseId: receiving.warehouseId,
        receivingId: receiving.id,
        confirmedById: actor.userId,
        notes: input.notes ?? null,
      },
    });

    for (const item of receiving.items) {
      const good = decimalToNumber(item.goodBaseQty);
      const qrt = decimalToNumber(item.quarantineBaseQty);

      if (good > 0) {
        await postInventoryMovement(
          {
            warehouseId: receiving.warehouseId,
            locationId: receiving.receivingLocationId,
            productId: item.productId,
            movementType: "INBOUND_RECEIPT",
            status: "AVAILABLE",
            qtyDelta: good,
            referenceType: "GRN",
            referenceId: grn.id,
            referenceCode: grn.code,
            idempotencyKey: `grn:${grn.id}:item:${item.id}:good`,
            reason: `Konfirmasi GRN ${grn.code} (barang baik)`,
            actorId: actor.userId,
          },
          tx,
        );

        if ("putawayTask" in tx && tx.putawayTask) {
          const putSeq = await nextDocumentCode(
            {
              warehouseId: receiving.warehouse.id,
              warehouseCode: receiving.warehouse.code,
              prefix: "PUT",
              timeZone: receiving.warehouse.timezone,
            },
            tx,
          );
          await tx.putawayTask.create({
            data: {
              code: putSeq.code,
              warehouseId: receiving.warehouseId,
              grnId: grn.id,
              productId: item.productId,
              fromLocationId: receiving.receivingLocationId,
              expectedQty: good,
              status: "PENDING",
            },
          });
        }
      }

      if (qrt > 0 && receiving.quarantineLocationId) {
        await postInventoryMovement(
          {
            warehouseId: receiving.warehouseId,
            locationId: receiving.quarantineLocationId,
            productId: item.productId,
            movementType: "INBOUND_RECEIPT",
            status: "QUARANTINE",
            qtyDelta: qrt,
            referenceType: "GRN",
            referenceId: grn.id,
            referenceCode: grn.code,
            idempotencyKey: `grn:${grn.id}:item:${item.id}:quarantine`,
            reason: `Konfirmasi GRN ${grn.code} (karantina/inspeksi)`,
            actorId: actor.userId,
          },
          tx,
        );
      }

      const lineReceived = roundQty(good + qrt);
      if (lineReceived > 0) {
        await tx.purchaseOrderItem.update({
          where: { id: item.purchaseOrderItemId },
          data: {
            receivedBaseQty: { increment: lineReceived },
          },
        });
      }
    }

    // Recompute PurchaseOrder fulfillment status (partial vs full)
    const allPoItems = await tx.purchaseOrderItem.findMany({
      where: { purchaseOrderId: receiving.inboundDelivery.purchaseOrderId },
      select: { orderedBaseQty: true, receivedBaseQty: true },
    });
    const fullyReceived =
      allPoItems.length > 0 &&
      allPoItems.every(
        (li) =>
          decimalToNumber(li.receivedBaseQty) >=
          decimalToNumber(li.orderedBaseQty),
      );

    await tx.purchaseOrder.update({
      where: { id: receiving.inboundDelivery.purchaseOrderId },
      data: {
        status: fullyReceived ? "RECEIVED" : "PARTIALLY_RECEIVED",
      },
    });

    await tx.inboundDelivery.update({
      where: { id: receiving.inboundDeliveryId },
      data: { status: "COMPLETED" },
    });

    await tx.receiving.update({
      where: { id: receiving.id },
      data: {
        status: "CONFIRMED",
        confirmedAt: grn.confirmedAt,
      },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "GRN_CONFIRMED",
        entityType: "GoodsReceiptNote",
        entityId: grn.id,
        warehouseId: receiving.warehouseId,
        after: {
          grnCode: grn.code,
          receivingCode: receiving.code,
          totalPostedUnits,
          poStatus: fullyReceived ? "RECEIVED" : "PARTIALLY_RECEIVED",
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return {
      grn,
      duplicated: false as const,
    };
  });
}

export async function listDiscrepancies(
  actor: AuthenticatedActor,
  query: Partial<ListDiscrepanciesQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadDiscrepancies(actor);

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );
  const { page, pageSize } = normalizePagination(query);

  if (allowedWarehouseIds.length === 0) {
    return {
      discrepancies: [],
      pagination: buildPaginationMeta(page, pageSize, 0),
    };
  }

  const where: Prisma.DiscrepancyWhereInput = {
    warehouseId: { in: allowedWarehouseIds },
    ...(query.receivingId ? { receivingId: query.receivingId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.type ? { type: query.type } : {}),
    ...(query.search
      ? {
          OR: [
            { description: { contains: query.search, mode: "insensitive" } },
            { actualProductName: { contains: query.search, mode: "insensitive" } },
            { product: { sku: { contains: query.search, mode: "insensitive" } } },
            { product: { name: { contains: query.search, mode: "insensitive" } } },
            { receiving: { code: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.discrepancy.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        receiving: { select: { id: true, code: true, status: true } },
        product: { select: { id: true, sku: true, name: true, baseUom: true } },
        reportedBy: { select: { id: true, employeeCode: true, fullName: true } },
        resolvedBy: { select: { id: true, employeeCode: true, fullName: true } },
      },
    }),
    db.discrepancy.count({ where }),
  ]);

  return {
    discrepancies: rows.map((row) => ({
      id: row.id,
      type: row.type,
      status: row.status,
      expectedQty: decimalToNumber(row.expectedQty),
      actualQty: decimalToNumber(row.actualQty),
      actualProductName: row.actualProductName,
      description: row.description,
      resolutionNote: row.resolutionNote,
      warehouse: row.warehouse,
      receiving: row.receiving,
      product: row.product,
      reportedBy: row.reportedBy,
      resolvedBy: row.resolvedBy,
      resolvedAt: row.resolvedAt,
      createdAt: row.createdAt,
    })),
    pagination: buildPaginationMeta(page, pageSize, total),
  };
}

export async function createDiscrepancy(
  actor: AuthenticatedActor,
  rawInput: CreateDiscrepancyInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = createDiscrepancySchema.parse(rawInput);
  assertAuthorized(actor, { permission: "discrepancy:create" });

  const receiving = await db.receiving.findUnique({
    where: { id: input.receivingId },
    select: {
      id: true,
      code: true,
      warehouseId: true,
      status: true,
      items: {
        select: {
          productId: true,
          expectedBaseQty: true,
        },
      },
      discrepancies: {
        where: { status: { in: ["OPEN", "APPROVED"] } },
        select: { productId: true, type: true, status: true },
      },
    },
  });

  if (!receiving) {
    throw notFoundError("Sesi penerimaan barang tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, receiving.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang penerimaan ini.");
  }
  if (receiving.status !== "IN_PROGRESS") {
    throw validationError(
      "Selisih hanya dapat dilaporkan pada sesi penerimaan berstatus IN_PROGRESS.",
    );
  }

  const product = await db.product.findUnique({
    where: { id: input.productId },
    select: { id: true, sku: true, name: true, baseUom: true },
  });
  if (!product) {
    throw validationError("Produk yang dilaporkan tidak ditemukan.");
  }

  const expectedQty = roundQty(input.expectedQty);
  const actualQty = roundQty(input.actualQty);

  assertValidQtyForUom(expectedQty, product.baseUom, "Jumlah diharapkan");
  assertValidQtyForUom(actualQty, product.baseUom, "Jumlah aktual");

  const hasDuplicateOpen = receiving.discrepancies?.some(
    (d) =>
      d.productId === input.productId &&
      d.type === input.type &&
      (d.status === undefined || d.status === "OPEN"),
  );
  if (hasDuplicateOpen) {
    throw validationError(
      "Masih ada laporan selisih OPEN dengan tipe dan produk yang sama pada sesi penerimaan ini.",
    );
  }

  if (input.type === "SHORTAGE" || input.type === "EXCESS") {
    const oppositeType = input.type === "SHORTAGE" ? "EXCESS" : "SHORTAGE";
    const hasContradictory = receiving.discrepancies?.some(
      (d) => d.productId === input.productId && d.type === oppositeType,
    );
    if (hasContradictory) {
      throw validationError(
        "Produk yang sama tidak dapat memiliki laporan selisih SHORTAGE dan EXCESS secara bersamaan pada sesi penerimaan yang sama.",
      );
    }
  }

  const receivingItem = receiving.items?.find(
    (i) => i.productId === input.productId,
  );
  if (!receivingItem) {
    throw validationError(
      "Produk yang dilaporkan tidak termasuk dalam sesi penerimaan ini.",
    );
  }
  const lineExpected = decimalToNumber(receivingItem.expectedBaseQty);
  if (expectedQty !== lineExpected) {
    throw validationError(
      `Jumlah diharapkan (${expectedQty}) harus sesuai dengan jumlah diharapkan pada sesi penerimaan (${lineExpected}).`,
    );
  }

  let normalizedActualProductName: string | null = null;
  if (input.type === "WRONG_ITEM") {
    const trimmedActual = (input.actualProductName ?? "").trim();
    if (trimmedActual.length < 2) {
      throw validationError(
        "Untuk selisih WRONG_ITEM (barang salah), nama/SKU produk aktual yang diterima wajib diisi (minimal 2 karakter).",
      );
    }
    const lowerActual = trimmedActual.toLowerCase();
    const expectedSku = (product.sku ?? "").trim().toLowerCase();
    const expectedName = (product.name ?? "").trim().toLowerCase();
    const expectedCombined = `${expectedSku} — ${expectedName}`;
    if (
      (expectedSku && lowerActual === expectedSku) ||
      (expectedName && lowerActual === expectedName) ||
      (expectedSku && expectedName && lowerActual === expectedCombined)
    ) {
      throw validationError(
        "Produk aktual yang diterima tidak boleh sama dengan produk yang diharapkan pada PO.",
      );
    }
    normalizedActualProductName = trimmedActual;
  }

  if (input.type === "SHORTAGE" && actualQty >= expectedQty) {
    throw validationError(
      "Untuk selisih SHORTAGE (kekurangan), jumlah aktual harus lebih kecil dari jumlah diharapkan.",
    );
  }
  if (input.type === "EXCESS" && actualQty <= expectedQty) {
    throw validationError(
      "Untuk selisih EXCESS (kelebihan), jumlah aktual harus lebih besar dari jumlah diharapkan.",
    );
  }
  if (input.type === "DAMAGED" && actualQty <= 0) {
    throw validationError(
      "Untuk selisih DAMAGED (rusak), jumlah aktual harus lebih besar dari nol.",
    );
  }
  if (input.type === "DAMAGED" && actualQty > expectedQty) {
    throw validationError(
      "Untuk selisih DAMAGED (rusak), jumlah aktual tidak boleh melebihi jumlah diharapkan. Laporkan sebagai EXCESS jika jumlah diterima melebihi pesanan.",
    );
  }
  if (input.type === "WRONG_ITEM" && actualQty <= 0) {
    throw validationError(
      "Untuk selisih WRONG_ITEM (barang salah), jumlah aktual harus lebih besar dari nol.",
    );
  }

  const created = await db.$transaction(async (tx) => {
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "receivings" WHERE "id" = ${receiving.id} FOR UPDATE
      `;
    }
    if (
      "receiving" in tx &&
      tx.receiving &&
      typeof tx.receiving.findUnique === "function"
    ) {
      const freshReceiving = await tx.receiving.findUnique({
        where: { id: receiving.id },
        select: {
          status: true,
          discrepancies: {
            where: { status: { in: ["OPEN", "APPROVED"] } },
            select: { productId: true, type: true, status: true },
          },
        },
      });
      if (!freshReceiving || freshReceiving.status !== "IN_PROGRESS") {
        throw validationError(
          "Selisih hanya dapat dilaporkan pada sesi penerimaan berstatus IN_PROGRESS.",
        );
      }
      const freshHasDuplicateOpen = freshReceiving.discrepancies.some(
        (d) =>
          d.productId === input.productId &&
          d.type === input.type &&
          d.status === "OPEN",
      );
      if (freshHasDuplicateOpen) {
        throw validationError(
          "Masih ada laporan selisih OPEN dengan tipe dan produk yang sama pada sesi penerimaan ini.",
        );
      }
      if (input.type === "SHORTAGE" || input.type === "EXCESS") {
        const oppositeType = input.type === "SHORTAGE" ? "EXCESS" : "SHORTAGE";
        const freshHasContradictory = freshReceiving.discrepancies.some(
          (d) => d.productId === input.productId && d.type === oppositeType,
        );
        if (freshHasContradictory) {
          throw validationError(
            "Produk yang sama tidak dapat memiliki laporan selisih SHORTAGE dan EXCESS secara bersamaan pada sesi penerimaan yang sama.",
          );
        }
      }
    }

    const disc = await tx.discrepancy.create({
      data: {
        warehouseId: receiving.warehouseId,
        receivingId: receiving.id,
        productId: input.productId,
        type: input.type,
        expectedQty,
        actualQty,
        actualProductName: normalizedActualProductName,
        status: "OPEN",
        description: input.description,
        reportedById: actor.userId,
      },
      select: { id: true, type: true, status: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "DISCREPANCY_REPORTED",
        entityType: "Discrepancy",
        entityId: disc.id,
        warehouseId: receiving.warehouseId,
        after: {
          receivingCode: receiving.code,
          productId: input.productId,
          type: input.type,
          expectedQty,
          actualQty,
          ...(normalizedActualProductName
            ? { actualProductName: normalizedActualProductName }
            : {}),
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return disc;
  });

  return created;
}

export async function resolveDiscrepancy(
  actor: AuthenticatedActor,
  id: string,
  rawInput: ResolveDiscrepancyInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = resolveDiscrepancySchema.parse(rawInput);
  assertAuthorized(actor, { permission: "discrepancy:approve" });

  const existing = await db.discrepancy.findUnique({
    where: { id },
    include: {
      receiving: { select: { status: true } },
    },
  });

  if (!existing) {
    throw notFoundError("Laporan selisih tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, existing.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang laporan selisih ini.");
  }
  if (existing.status !== "OPEN") {
    throw validationError("Laporan selisih ini sudah diselesaikan sebelumnya.");
  }
  if (existing.receiving && existing.receiving.status !== "IN_PROGRESS") {
    throw validationError(
      "Laporan selisih hanya dapat diselesaikan selama sesi penerimaan berstatus IN_PROGRESS.",
    );
  }

  assertSeparationOfDuties(
    actor.userId,
    existing.reportedById,
    "laporan selisih penerimaan",
  );

  const resolved = await db.$transaction(async (tx) => {
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      if (existing.receivingId) {
        await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "receivings" WHERE "id" = ${existing.receivingId} FOR UPDATE
        `;
      }
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "discrepancies" WHERE "id" = ${id} FOR UPDATE
      `;
    }
    if (
      "discrepancy" in tx &&
      tx.discrepancy &&
      typeof tx.discrepancy.findUnique === "function"
    ) {
      const freshDisc = await tx.discrepancy.findUnique({
        where: { id },
        select: {
          status: true,
          receiving: { select: { status: true } },
        },
      });
      if (!freshDisc || freshDisc.status !== "OPEN") {
        throw validationError(
          "Laporan selisih ini sudah diselesaikan sebelumnya.",
        );
      }
      if (freshDisc.receiving && freshDisc.receiving.status !== "IN_PROGRESS") {
        throw validationError(
          "Laporan selisih hanya dapat diselesaikan selama sesi penerimaan berstatus IN_PROGRESS.",
        );
      }
    }

    const disc = await tx.discrepancy.update({
      where: { id },
      data: {
        status: input.decision,
        resolutionNote: input.resolutionNote ?? null,
        resolvedById: actor.userId,
        resolvedAt: new Date(),
      },
      select: { id: true, status: true, resolvedAt: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "DISCREPANCY_RESOLVED",
        entityType: "Discrepancy",
        entityId: disc.id,
        warehouseId: existing.warehouseId,
        before: { status: existing.status },
        after: {
          status: disc.status,
          resolutionNote: input.resolutionNote ?? null,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return disc;
  });

  return resolved;
}

export async function cancelReceiving(
  actor: AuthenticatedActor,
  id: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  if (
    !hasPermission(actor, "receiving:execute") &&
    !hasPermission(actor, "inbound_delivery:manage")
  ) {
    throw forbiddenError(
      "Anda tidak memiliki izin untuk membatalkan sesi penerimaan barang.",
    );
  }

  return db.$transaction(async (tx) => {
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "receivings" WHERE "id" = ${id} FOR UPDATE
      `;
    }

    const existing = await tx.receiving.findUnique({
      where: { id },
      select: {
        id: true,
        code: true,
        warehouseId: true,
        inboundDeliveryId: true,
        status: true,
        grn: { select: { id: true } },
      },
    });
    if (!existing) {
      throw notFoundError("Sesi penerimaan barang tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, existing.warehouseId)) {
      throw forbiddenError(
        "Anda tidak memiliki akses ke gudang penerimaan ini.",
      );
    }
    if (existing.status !== "IN_PROGRESS" || existing.grn) {
      throw validationError(
        "Hanya sesi penerimaan berstatus IN_PROGRESS yang belum memiliki GRN yang dapat dibatalkan.",
      );
    }

    const cancelled = await tx.receiving.update({
      where: { id: existing.id },
      data: { status: "CANCELLED" },
      select: { id: true, code: true, status: true },
    });

    // Automatically close any OPEN discrepancies on the cancelled receiving session
    // so they cannot remain permanently stuck OPEN in the manager review queue.
    // Leave resolvedById null (system auto-close) so cancelling by the original
    // discrepancy reporter satisfies the DB CHECK constraint
    // discrepancies_sod_resolver_neq_reporter.
    if (tx.discrepancy?.updateMany) {
      await tx.discrepancy.updateMany({
        where: { receivingId: existing.id, status: "OPEN" },
        data: {
          status: "REJECTED",
          resolvedById: null,
          resolvedAt: new Date(),
          resolutionNote: "Sesi penerimaan dibatalkan.",
        },
      });
    }

    await tx.inboundDelivery.update({
      where: { id: existing.inboundDeliveryId },
      data: { status: "ARRIVED" },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "RECEIVING_CANCELLED",
        entityType: "Receiving",
        entityId: existing.id,
        warehouseId: existing.warehouseId,
        before: { status: existing.status, deliveryStatus: "RECEIVING" },
        after: { status: "CANCELLED", deliveryStatus: "ARRIVED" },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return cancelled;
  });
}

export async function reverseGrn(
  actor: AuthenticatedActor,
  id: string,
  rawInput: ReverseGrnInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = reverseGrnSchema.parse(rawInput);
  assertAuthorized(actor, { permission: "grn:reverse" });

  return db.$transaction(async (tx) => {
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "receivings" WHERE "id" = ${id} FOR UPDATE
      `;
    }

    const existing = await tx.receiving.findUnique({
      where: { id },
      include: {
        grn: true,
        items: true,
        inboundDelivery: {
          include: {
            purchaseOrder: {
              include: { items: true },
            },
          },
        },
      },
    });

    if (!existing) {
      throw notFoundError("Sesi penerimaan barang tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, existing.warehouseId)) {
      throw forbiddenError(
        "Anda tidak memiliki akses ke gudang penerimaan ini.",
      );
    }
    if (existing.status !== "CONFIRMED" || !existing.grn) {
      throw validationError(
        "Hanya GRN berstatus CONFIRMED yang dapat dibalikkan (reversal).",
      );
    }

    // Lock parent Purchase Order FOR UPDATE so concurrent confirmGrn / reverseGrn
    // serialize and PO received quantities / active delivery checks stay consistent.
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "purchase_orders" WHERE "id" = ${existing.inboundDelivery.purchaseOrder.id} FOR UPDATE
      `;
    }

    // Preserve single-active-delivery-per-PO invariant before reopening this delivery to ARRIVED.
    if (tx.inboundDelivery?.findFirst) {
      const otherActiveDelivery = await tx.inboundDelivery.findFirst({
        where: {
          purchaseOrderId: existing.inboundDelivery.purchaseOrder.id,
          id: { not: existing.inboundDeliveryId },
          status: { in: ["SCHEDULED", "ARRIVED", "RECEIVING"] },
        },
        select: { id: true, code: true },
      });
      if (otherActiveDelivery) {
        throw validationError(
          `GRN tidak dapat dibalikkan karena sudah ada kedatangan aktif lain (${otherActiveDelivery.code}) pada Purchase Order ini.`,
        );
      }
    }

    // Lock all putaway tasks for this GRN FOR UPDATE before debiting stock to prevent
    // TOCTOU races and AB-BA deadlocks with confirmPutawayTask.
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      const lockedPutaways = await tx.$queryRaw<
        Array<{ id: string; status: string }>
      >`
        SELECT "id", "status" FROM "putaway_tasks" WHERE "grn_id" = ${existing.grn.id} ORDER BY "id" ASC FOR UPDATE
      `;
      if (
        Array.isArray(lockedPutaways) &&
        lockedPutaways.some((t) => t.status !== "PENDING")
      ) {
        throw validationError(
          "GRN tidak dapat dibalikkan karena tugas putaway sudah diproses atau selesai.",
        );
      }
    } else {
      const startedPutaway = await tx.putawayTask.findFirst({
        where: {
          grnId: existing.grn.id,
          status: { not: "PENDING" },
        },
        select: { id: true },
      });
      if (startedPutaway) {
        throw validationError(
          "GRN tidak dapat dibalikkan karena tugas putaway sudah diproses atau selesai.",
        );
      }
    }

    // Cancel all PENDING putaway tasks while holding their FOR UPDATE locks,
    // before debiting inventory_balances.
    await tx.putawayTask.updateMany({
      where: { grnId: existing.grn.id, status: "PENDING" },
      data: { status: "CANCELLED" },
    });

    // Post compensating REVERSAL ledger entries under row locks.
    // If stock was moved, reserved, or adjusted, postInventoryMovement throws 400 and rolls back.
    for (const item of existing.items) {
      const goodQty = roundQty(decimalToNumber(item.goodBaseQty));
      const qrtQty = roundQty(decimalToNumber(item.quarantineBaseQty));

      if (goodQty > 0) {
        await postInventoryMovement(
          {
            warehouseId: existing.warehouseId,
            locationId: existing.receivingLocationId,
            productId: item.productId,
            movementType: "REVERSAL",
            status: "AVAILABLE",
            qtyDelta: -goodQty,
            referenceType: "GRN_REVERSAL",
            referenceId: existing.grn.id,
            referenceCode: existing.grn.code,
            idempotencyKey: `grn-rev:${existing.grn.id}:${item.id}:good`,
            reason: `Pembalikan GRN ${existing.grn.code}: ${input.reason}`,
            actorId: actor.userId,
          },
          tx,
        );
      }

      if (qrtQty > 0 && existing.quarantineLocationId) {
        await postInventoryMovement(
          {
            warehouseId: existing.warehouseId,
            locationId: existing.quarantineLocationId,
            productId: item.productId,
            movementType: "REVERSAL",
            status: "QUARANTINE",
            qtyDelta: -qrtQty,
            referenceType: "GRN_REVERSAL",
            referenceId: existing.grn.id,
            referenceCode: existing.grn.code,
            idempotencyKey: `grn-rev:${existing.grn.id}:${item.id}:qrt`,
            reason: `Pembalikan GRN ${existing.grn.code}: ${input.reason}`,
            actorId: actor.userId,
          },
          tx,
        );
      }
    }

    // Roll back PO item received quantities and recompute PO status from fresh PO-locked rows
    const freshPoItems =
      typeof tx.purchaseOrderItem?.findMany === "function"
        ? await tx.purchaseOrderItem.findMany({
            where: { purchaseOrderId: existing.inboundDelivery.purchaseOrder.id },
            select: { id: true, orderedBaseQty: true, receivedBaseQty: true },
          })
        : existing.inboundDelivery.purchaseOrder.items;

    const reversedByPoItem = new Map<string, number>();
    for (const item of existing.items) {
      const totalItemQty = roundQty(
        decimalToNumber(item.goodBaseQty) +
          decimalToNumber(item.quarantineBaseQty),
      );
      if (totalItemQty > 0) {
        reversedByPoItem.set(
          item.purchaseOrderItemId,
          roundQty((reversedByPoItem.get(item.purchaseOrderItemId) ?? 0) + totalItemQty),
        );
      }
    }

    let anyReceivedRemaining = false;
    let allFullyReceived = freshPoItems.length > 0;
    for (const poItem of freshPoItems) {
      const currentReceived = roundQty(decimalToNumber(poItem.receivedBaseQty));
      const ordered = roundQty(decimalToNumber(poItem.orderedBaseQty));
      const delta = reversedByPoItem.get(poItem.id) ?? 0;
      const nextReceived = roundQty(Math.max(0, currentReceived - delta));
      if (delta > 0) {
        await tx.purchaseOrderItem.update({
          where: { id: poItem.id },
          data: { receivedBaseQty: nextReceived },
        });
      }
      if (nextReceived > 0) {
        anyReceivedRemaining = true;
      }
      if (nextReceived < ordered) {
        allFullyReceived = false;
      }
    }

    const nextPoStatus = allFullyReceived
      ? "RECEIVED"
      : anyReceivedRemaining
        ? "PARTIALLY_RECEIVED"
        : "APPROVED";
    await tx.purchaseOrder.update({
      where: { id: existing.inboundDelivery.purchaseOrder.id },
      data: { status: nextPoStatus },
    });

    await tx.inboundDelivery.update({
      where: { id: existing.inboundDeliveryId },
      data: { status: "ARRIVED" },
    });

    const reversedReceiving = await tx.receiving.update({
      where: { id: existing.id },
      data: { status: "CANCELLED" },
      select: { id: true, code: true, status: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "GRN_REVERSED",
        entityType: "GoodsReceiptNote",
        entityId: existing.grn.id,
        warehouseId: existing.warehouseId,
        before: {
          receivingStatus: existing.status,
          deliveryStatus: existing.inboundDelivery.status,
          poStatus: existing.inboundDelivery.purchaseOrder.status,
        },
        after: {
          receivingStatus: "CANCELLED",
          deliveryStatus: "ARRIVED",
          poStatus: nextPoStatus,
          reason: input.reason,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return {
      ...reversedReceiving,
      grnCode: existing.grn.code,
      poStatus: nextPoStatus,
    };
  });
}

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
  postInventoryMovement,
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
  confirmGrnSchema,
  createDiscrepancySchema,
  createReceivingSchema,
  recordReceivingItemSchema,
  resolveDiscrepancySchema,
  type ConfirmGrnInput,
  type CreateDiscrepancyInput,
  type CreateReceivingInput,
  type ListDiscrepanciesQuery,
  type ListReceivingsQuery,
  type RecordReceivingItemInput,
  type ResolveDiscrepancyInput,
} from "./receiving.schema";

function assertCanReadReceivings(actor: AuthenticatedActor): void {
  if (
    !hasPermission(actor, "receiving:execute") &&
    !hasPermission(actor, "grn:confirm") &&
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
    !hasPermission(actor, "receiving:execute")
  ) {
    throw forbiddenError(
      "Anda tidak memiliki izin untuk melihat data selisih (discrepancy).",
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
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));

  if (allowedWarehouseIds.length === 0) {
    return {
      receivings: [],
      pagination: { page, pageSize, total: 0, totalPages: 1 },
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
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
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
        orderBy: { createdAt: "desc" },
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
          select: {
            id: true,
            status: true,
            type: true,
            productId: true,
            actualQty: true,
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

    const approvedOveragesByProduct = new Map<string, number>();
    for (const d of receiving.discrepancies) {
      if (d.status === "APPROVED" && d.type === "EXCESS") {
        const prev = approvedOveragesByProduct.get(d.productId) ?? 0;
        approvedOveragesByProduct.set(
          d.productId,
          Math.max(prev, decimalToNumber(d.actualQty)),
        );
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
      if (receivedTotal > expected) {
        const approvedMax = approvedOveragesByProduct.get(item.productId);
        if (approvedMax === undefined || receivedTotal > approvedMax) {
          throw validationError(
            `Jumlah diterima (${receivedTotal}) melebihi jumlah diharapkan (${expected}). Laporkan dan dapatkan persetujuan selisih EXCESS (kelebihan) terlebih dahulu sebelum konfirmasi GRN.`,
          );
        }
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
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));

  if (allowedWarehouseIds.length === 0) {
    return {
      discrepancies: [],
      pagination: { page, pageSize, total: 0, totalPages: 1 },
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
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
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
    select: { id: true, code: true, warehouseId: true, status: true },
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
    select: { id: true, baseUom: true },
  });
  if (!product) {
    throw validationError("Produk yang dilaporkan tidak ditemukan.");
  }

  assertValidQtyForUom(
    roundQty(input.expectedQty),
    product.baseUom,
    "Jumlah diharapkan",
  );
  assertValidQtyForUom(
    roundQty(input.actualQty),
    product.baseUom,
    "Jumlah aktual",
  );

  const created = await db.$transaction(async (tx) => {
    const disc = await tx.discrepancy.create({
      data: {
        warehouseId: receiving.warehouseId,
        receivingId: receiving.id,
        productId: input.productId,
        type: input.type,
        expectedQty: roundQty(input.expectedQty),
        actualQty: roundQty(input.actualQty),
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
          expectedQty: input.expectedQty,
          actualQty: input.actualQty,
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

  assertSeparationOfDuties(
    actor.userId,
    existing.reportedById,
    "laporan selisih penerimaan",
  );

  const resolved = await db.$transaction(async (tx) => {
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

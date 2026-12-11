import type { Prisma, PrismaClient } from "@prisma/client";
import {
  forbiddenError,
  notFoundError,
  validationError,
} from "@/lib/errors";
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
  hasPermission,
  hasWarehouseAccess,
  type AuthenticatedActor,
} from "@/server/security/rbac";
import {
  createShipmentSchema,
  recordPodSchema,
  verifyPackageSchema,
  type CreateShipmentInput,
  type ListShipmentsQuery,
  type RecordPodInput,
  type VerifyPackageInput,
} from "./outbound.schema";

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

function assertCanReadShipments(actor: AuthenticatedActor) {
  if (
    !hasPermission(actor, "dispatch:post") &&
    !hasPermission(actor, "so:read") &&
    !hasPermission(actor, "do:manage")
  ) {
    throw forbiddenError("Anda tidak memiliki izin untuk melihat pengiriman.");
  }
}

async function lockShipmentRow(tx: Prisma.TransactionClient, id: string) {
  if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "shipments" WHERE "id" = ${id} FOR UPDATE
    `;
  }
}

export async function listShipments(
  actor: AuthenticatedActor,
  query: Partial<ListShipmentsQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadShipments(actor);

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));

  if (allowedWarehouseIds.length === 0) {
    return {
      shipments: [],
      pagination: { page, pageSize, total: 0, totalPages: 1 },
    };
  }

  const where: Prisma.ShipmentWhereInput = {
    warehouseId: { in: allowedWarehouseIds },
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { code: { contains: query.search, mode: "insensitive" } },
            { suratJalanCode: { contains: query.search, mode: "insensitive" } },
            { carrierName: { contains: query.search, mode: "insensitive" } },
            { vehicleNumber: { contains: query.search, mode: "insensitive" } },
            {
              deliveryOrder: {
                code: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              deliveryOrder: {
                salesOrder: {
                  customer: { name: { contains: query.search, mode: "insensitive" } },
                },
              },
            },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.shipment.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        deliveryOrder: {
          select: {
            id: true,
            code: true,
            salesOrder: {
              select: {
                id: true,
                code: true,
                customer: { select: { id: true, code: true, name: true } },
              },
            },
            _count: { select: { packages: true } },
          },
        },
        pod: { select: { status: true, recipientName: true, receivedAt: true } },
      },
    }),
    db.shipment.count({ where }),
  ]);

  return {
    shipments: rows.map((row) => ({
      id: row.id,
      code: row.code,
      suratJalanCode: row.suratJalanCode,
      status: row.status,
      carrierName: row.carrierName,
      vehicleNumber: row.vehicleNumber,
      driverName: row.driverName,
      trackingNumber: row.trackingNumber,
      dispatchedAt: row.dispatchedAt,
      warehouse: row.warehouse,
      deliveryOrder: {
        id: row.deliveryOrder.id,
        code: row.deliveryOrder.code,
        salesOrder: row.deliveryOrder.salesOrder,
        packageCount: row.deliveryOrder._count.packages,
      },
      pod: row.pod,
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

export async function getShipmentById(
  actor: AuthenticatedActor,
  id: string,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadShipments(actor);

  const row = await db.shipment.findUnique({
    where: { id },
    include: {
      warehouse: { select: { id: true, code: true, name: true, address: true } },
      dispatchLocation: { select: { id: true, code: true, name: true } },
      createdBy: { select: { id: true, employeeCode: true, fullName: true } },
      dispatchedBy: { select: { id: true, employeeCode: true, fullName: true } },
      deliveryOrder: {
        include: {
          stagingLocation: { select: { id: true, code: true, name: true } },
          salesOrder: {
            select: {
              id: true,
              code: true,
              customerPoRef: true,
              customer: {
                select: {
                  id: true,
                  code: true,
                  name: true,
                  contactName: true,
                  phone: true,
                  address: true,
                },
              },
            },
          },
          items: {
            orderBy: { createdAt: "asc" },
            include: {
              product: { select: { id: true, sku: true, name: true, baseUom: true } },
            },
          },
          packages: {
            orderBy: { createdAt: "asc" },
            include: {
              items: {
                include: {
                  product: { select: { id: true, sku: true, name: true, baseUom: true } },
                },
              },
            },
          },
        },
      },
      pod: {
        include: {
          recordedBy: { select: { id: true, employeeCode: true, fullName: true } },
        },
      },
    },
  });

  if (!row) {
    throw notFoundError("Pengiriman tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, row.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang pengiriman ini.");
  }

  return {
    id: row.id,
    code: row.code,
    suratJalanCode: row.suratJalanCode,
    status: row.status,
    carrierName: row.carrierName,
    vehicleNumber: row.vehicleNumber,
    driverName: row.driverName,
    driverPhone: row.driverPhone,
    trackingNumber: row.trackingNumber,
    notes: row.notes,
    warehouse: row.warehouse,
    dispatchLocation: row.dispatchLocation,
    createdBy: row.createdBy,
    dispatchedBy: row.dispatchedBy,
    dispatchedAt: row.dispatchedAt,
    createdAt: row.createdAt,
    deliveryOrder: {
      id: row.deliveryOrder.id,
      code: row.deliveryOrder.code,
      status: row.deliveryOrder.status,
      stagingLocation: row.deliveryOrder.stagingLocation,
      salesOrder: row.deliveryOrder.salesOrder,
      items: row.deliveryOrder.items.map((it) => ({
        id: it.id,
        product: it.product,
        requestedBaseQty: decimalToNumber(it.requestedBaseQty),
        packedBaseQty: decimalToNumber(it.packedBaseQty),
        dispatchedBaseQty: decimalToNumber(it.dispatchedBaseQty),
      })),
      packages: row.deliveryOrder.packages.map((pkg) => ({
        id: pkg.id,
        code: pkg.code,
        weightKg: decimalToNumber(pkg.weightKg),
        lengthCm: pkg.lengthCm !== null ? decimalToNumber(pkg.lengthCm) : null,
        widthCm: pkg.widthCm !== null ? decimalToNumber(pkg.widthCm) : null,
        heightCm: pkg.heightCm !== null ? decimalToNumber(pkg.heightCm) : null,
        verifiedAt: pkg.verifiedAt,
        items: pkg.items.map((pi) => ({
          id: pi.id,
          product: pi.product,
          qtyBase: decimalToNumber(pi.qtyBase),
        })),
      })),
    },
    pod: row.pod
      ? {
          id: row.pod.id,
          status: row.pod.status,
          recipientName: row.pod.recipientName,
          recipientTitle: row.pod.recipientTitle,
          receivedAt: row.pod.receivedAt,
          notes: row.pod.notes,
          recordedBy: row.pod.recordedBy,
          createdAt: row.pod.createdAt,
        }
      : null,
  };
}

/**
 * Creates a Shipment + generates Surat Jalan code (SJ-{WH}-{YYYYMM}-{0001})
 * for a PACKED Delivery Order.
 */
export async function createShipment(
  actor: AuthenticatedActor,
  rawInput: CreateShipmentInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = createShipmentSchema.parse(rawInput);
  assertAuthorized(actor, { permission: "dispatch:post" });

  return db.$transaction(async (tx) => {
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "delivery_orders" WHERE "id" = ${input.deliveryOrderId} FOR UPDATE
      `;
    }

    const deliveryOrder = await tx.deliveryOrder.findUnique({
      where: { id: input.deliveryOrderId },
      include: {
        warehouse: { select: { id: true, code: true, timezone: true } },
        shipment: { select: { id: true } },
      },
    });

    if (!deliveryOrder) {
      throw notFoundError("Delivery Order tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, deliveryOrder.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang Delivery Order ini.");
    }
    if (deliveryOrder.status !== "PACKED") {
      throw validationError(
        "Pengiriman hanya dapat dibuat untuk Delivery Order berstatus PACKED.",
      );
    }
    if (deliveryOrder.shipment) {
      throw validationError(
        "Delivery Order ini sudah memiliki data pengiriman.",
      );
    }

    if (input.dispatchLocationId) {
      const dispatchLoc = await tx.location.findUnique({
        where: { id: input.dispatchLocationId },
        select: { id: true, warehouseId: true, type: true, isActive: true },
      });
      if (
        !dispatchLoc ||
        dispatchLoc.warehouseId !== deliveryOrder.warehouseId ||
        !dispatchLoc.isActive ||
        dispatchLoc.type !== "DISPATCH"
      ) {
        throw validationError(
          "Lokasi dispatch tidak valid atau bukan lokasi DISPATCH aktif pada gudang ini.",
        );
      }
    }

    const [shpSeq, sjSeq] = await Promise.all([
      nextDocumentCode(
        {
          warehouseId: deliveryOrder.warehouse.id,
          warehouseCode: deliveryOrder.warehouse.code,
          prefix: "SHP",
          timeZone: deliveryOrder.warehouse.timezone,
        },
        tx,
      ),
      nextDocumentCode(
        {
          warehouseId: deliveryOrder.warehouse.id,
          warehouseCode: deliveryOrder.warehouse.code,
          prefix: "SJ",
          timeZone: deliveryOrder.warehouse.timezone,
        },
        tx,
      ),
    ]);

    const created = await tx.shipment.create({
      data: {
        code: shpSeq.code,
        suratJalanCode: sjSeq.code,
        warehouseId: deliveryOrder.warehouseId,
        deliveryOrderId: deliveryOrder.id,
        dispatchLocationId: input.dispatchLocationId || null,
        carrierName: input.carrierName || null,
        vehicleNumber: input.vehicleNumber || null,
        driverName: input.driverName || null,
        driverPhone: input.driverPhone || null,
        trackingNumber: input.trackingNumber || null,
        notes: input.notes || null,
        status: "STAGED",
        createdById: actor.userId,
      },
      select: {
        id: true,
        code: true,
        suratJalanCode: true,
        status: true,
        warehouseId: true,
      },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "SHIPMENT_CREATED",
        entityType: "Shipment",
        entityId: created.id,
        warehouseId: deliveryOrder.warehouseId,
        after: {
          code: created.code,
          suratJalanCode: created.suratJalanCode,
          deliveryOrderId: deliveryOrder.id,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return created;
  });
}

/**
 * Verifies a Package barcode on a STAGED Shipment before dispatch loading.
 */
export async function verifyShipmentPackage(
  actor: AuthenticatedActor,
  id: string,
  rawInput: VerifyPackageInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = verifyPackageSchema.parse(rawInput);
  assertAuthorized(actor, { permission: "dispatch:post" });

  return db.$transaction(async (tx) => {
    await lockShipmentRow(tx, id);

    const shipment = await tx.shipment.findUnique({
      where: { id },
      include: {
        deliveryOrder: {
          include: {
            packages: { select: { id: true, code: true, verifiedAt: true } },
          },
        },
      },
    });

    if (!shipment) {
      throw notFoundError("Pengiriman tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, shipment.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang pengiriman ini.");
    }
    if (shipment.status !== "STAGED") {
      throw validationError(
        "Verifikasi paket hanya dapat dilakukan pada pengiriman berstatus STAGED.",
      );
    }

    const codeNormalized = input.packageCode.trim().toUpperCase();
    const pkg = shipment.deliveryOrder.packages.find(
      (p) => p.code.toUpperCase() === codeNormalized,
    );
    if (!pkg) {
      throw validationError(
        `Paket ${input.packageCode} tidak termasuk dalam pengiriman ini.`,
      );
    }

    if (pkg.verifiedAt) {
      return { packageId: pkg.id, code: pkg.code, alreadyVerified: true };
    }

    const updated = await tx.package.update({
      where: { id: pkg.id },
      data: { verifiedAt: new Date() },
      select: { id: true, code: true, verifiedAt: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "SHIPMENT_PACKAGE_VERIFIED",
        entityType: "Package",
        entityId: updated.id,
        warehouseId: shipment.warehouseId,
        after: { shipmentId: shipment.id, packageCode: updated.code },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return {
      packageId: updated.id,
      code: updated.code,
      verifiedAt: updated.verifiedAt,
      alreadyVerified: false,
    };
  });
}

/**
 * Posts Dispatch: verifies all packages are scanned/verified, deducts physical
 * STAGED stock via OUTBOUND_DISPATCH movements, updates DO & SO fulfillment statuses.
 */
export async function dispatchShipment(
  actor: AuthenticatedActor,
  id: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "dispatch:post" });

  return db.$transaction(async (tx) => {
    await lockShipmentRow(tx, id);

    const shipment = await tx.shipment.findUnique({
      where: { id },
      include: {
        deliveryOrder: {
          include: {
            items: true,
            packages: { select: { id: true, code: true, verifiedAt: true } },
          },
        },
      },
    });

    if (!shipment) {
      throw notFoundError("Pengiriman tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, shipment.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang pengiriman ini.");
    }
    if (shipment.status !== "STAGED") {
      throw validationError(
        "Hanya pengiriman berstatus STAGED yang dapat diposting dispatch.",
      );
    }

    if (shipment.deliveryOrder.packages.length === 0) {
      throw validationError("Pengiriman tidak memiliki paket untuk dikirim.");
    }

    const unverified = shipment.deliveryOrder.packages.filter(
      (p) => !p.verifiedAt,
    );
    if (unverified.length > 0) {
      throw validationError(
        `Masih ada ${unverified.length} paket yang belum diverifikasi sebelum pemuatan (${unverified.map((p) => p.code).join(", ")}).`,
      );
    }

    // Lock parent SalesOrder row so concurrent dispatches across multiple DOs
    // cannot race when recomputing SalesOrder.status.
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "sales_orders" WHERE "id" = ${shipment.deliveryOrder.salesOrderId} FOR UPDATE
      `;
    }

    // Deduct physical inventory from STAGED balance at staging location
    for (const item of shipment.deliveryOrder.items) {
      const dispatchQty = decimalToNumber(item.packedBaseQty);
      if (dispatchQty <= 0) continue;

      await postInventoryMovement(
        {
          warehouseId: shipment.warehouseId,
          locationId: shipment.deliveryOrder.stagingLocationId,
          productId: item.productId,
          movementType: "OUTBOUND_DISPATCH",
          status: "STAGED",
          qtyDelta: -dispatchQty,
          referenceType: "SHIPMENT",
          referenceId: shipment.id,
          referenceCode: shipment.suratJalanCode,
          idempotencyKey: `dispatch:${shipment.id}:${item.id}`,
          reason: `Dispatch ${shipment.code} / ${shipment.suratJalanCode}`,
          actorId: actor.userId,
        },
        tx,
      );

      await tx.deliveryOrderItem.update({
        where: { id: item.id },
        data: { dispatchedBaseQty: dispatchQty },
      });

      await tx.salesOrderItem.update({
        where: { id: item.salesOrderItemId },
        data: { dispatchedBaseQty: { increment: dispatchQty } },
      });
    }

    const now = new Date();
    const updatedShipment = await tx.shipment.update({
      where: { id: shipment.id },
      data: {
        status: "DISPATCHED",
        dispatchedById: actor.userId,
        dispatchedAt: now,
      },
      select: {
        id: true,
        code: true,
        suratJalanCode: true,
        status: true,
        dispatchedAt: true,
      },
    });

    await tx.deliveryOrder.update({
      where: { id: shipment.deliveryOrderId },
      data: {
        status: "DISPATCHED",
        dispatchedAt: now,
      },
    });

    // Recompute SalesOrder fulfillment status (PARTIALLY_FULFILLED vs FULFILLED)
    const soItems = await tx.salesOrderItem.findMany({
      where: { salesOrderId: shipment.deliveryOrder.salesOrderId },
      select: { orderedBaseQty: true, dispatchedBaseQty: true },
    });

    const allFulfilled =
      soItems.length > 0 &&
      soItems.every(
        (i) =>
          roundQty(decimalToNumber(i.dispatchedBaseQty)) >=
          roundQty(decimalToNumber(i.orderedBaseQty)),
      );

    const nextSoStatus = allFulfilled ? "FULFILLED" : "PARTIALLY_FULFILLED";
    await tx.salesOrder.update({
      where: { id: shipment.deliveryOrder.salesOrderId },
      data: { status: nextSoStatus },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "SHIPMENT_DISPATCHED",
        entityType: "Shipment",
        entityId: updatedShipment.id,
        warehouseId: shipment.warehouseId,
        before: { status: "STAGED" },
        after: {
          status: "DISPATCHED",
          suratJalanCode: updatedShipment.suratJalanCode,
          salesOrderStatus: nextSoStatus,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return { shipment: updatedShipment, salesOrderStatus: nextSoStatus };
  });
}

/**
 * Records Proof of Delivery (POD) on a DISPATCHED Shipment.
 */
export async function recordProofOfDelivery(
  actor: AuthenticatedActor,
  id: string,
  rawInput: RecordPodInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = recordPodSchema.parse(rawInput);
  assertAuthorized(actor, { permission: "dispatch:post" });

  return db.$transaction(async (tx) => {
    await lockShipmentRow(tx, id);

    const shipment = await tx.shipment.findUnique({
      where: { id },
      include: { pod: { select: { id: true } } },
    });

    if (!shipment) {
      throw notFoundError("Pengiriman tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, shipment.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang pengiriman ini.");
    }
    if (shipment.status !== "DISPATCHED") {
      throw validationError(
        "Proof of Delivery hanya dapat dicatat untuk pengiriman berstatus DISPATCHED.",
      );
    }
    if (shipment.pod) {
      throw validationError(
        "Proof of Delivery untuk pengiriman ini sudah tercatat.",
      );
    }

    const parsedReceivedAt = new Date(input.receivedAt);
    if (
      shipment.dispatchedAt &&
      parsedReceivedAt.getTime() < shipment.dispatchedAt.getTime() - 60_000
    ) {
      throw validationError(
        "Waktu penerimaan (POD) tidak boleh lebih awal dari waktu pengiriman (dispatch).",
      );
    }

    const pod = await tx.proofOfDelivery.create({
      data: {
        shipmentId: shipment.id,
        status: input.status,
        recipientName: input.recipientName,
        recipientTitle: input.recipientTitle || null,
        receivedAt: parsedReceivedAt,
        notes: input.notes || null,
        recordedById: actor.userId,
      },
    });

    await tx.shipment.update({
      where: { id: shipment.id },
      data: { status: input.status },
    });

    if (input.status === "DELIVERED") {
      await tx.deliveryOrder.update({
        where: { id: shipment.deliveryOrderId },
        data: { status: "DELIVERED" },
      });
    }

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "SHIPMENT_POD_RECORDED",
        entityType: "ProofOfDelivery",
        entityId: pod.id,
        warehouseId: shipment.warehouseId,
        after: {
          shipmentId: shipment.id,
          status: input.status,
          recipientName: input.recipientName,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return pod;
  });
}

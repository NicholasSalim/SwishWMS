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
  hasPermission,
  hasWarehouseAccess,
  type AuthenticatedActor,
} from "@/server/security/rbac";
import {
  createDeliveryOrderSchema,
  createPackageSchema,
  verifyCheckingSchema,
  type CreateDeliveryOrderInput,
  type CreatePackageInput,
  type ListDeliveryOrdersQuery,
  type VerifyCheckingInput,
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

function assertCanReadDeliveryOrders(actor: AuthenticatedActor) {
  if (
    !hasPermission(actor, "so:read") &&
    !hasPermission(actor, "do:manage") &&
    !hasPermission(actor, "picking:execute") &&
    !hasPermission(actor, "checking:verify") &&
    !hasPermission(actor, "packing:execute") &&
    !hasPermission(actor, "dispatch:post")
  ) {
    throw forbiddenError("Anda tidak memiliki izin untuk melihat Delivery Order.");
  }
}

async function lockDeliveryOrderRow(tx: Prisma.TransactionClient, id: string) {
  if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "delivery_orders" WHERE "id" = ${id} FOR UPDATE
    `;
  }
}

export async function listDeliveryOrders(
  actor: AuthenticatedActor,
  query: Partial<ListDeliveryOrdersQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadDeliveryOrders(actor);

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));

  if (allowedWarehouseIds.length === 0) {
    return {
      deliveryOrders: [],
      pagination: { page, pageSize, total: 0, totalPages: 1 },
    };
  }

  const where: Prisma.DeliveryOrderWhereInput = {
    warehouseId: { in: allowedWarehouseIds },
    ...(query.salesOrderId ? { salesOrderId: query.salesOrderId } : {}),
    ...(query.status
      ? { status: query.status }
      : query.queue === "packing"
        ? { status: { in: ["PICKED", "CHECKING", "PACKED"] } }
        : {}),
    ...(query.search
      ? {
          OR: [
            { code: { contains: query.search, mode: "insensitive" } },
            { salesOrder: { code: { contains: query.search, mode: "insensitive" } } },
            {
              salesOrder: {
                customer: { name: { contains: query.search, mode: "insensitive" } },
              },
            },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.deliveryOrder.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        stagingLocation: { select: { id: true, code: true, name: true } },
        salesOrder: {
          select: {
            id: true,
            code: true,
            customer: { select: { id: true, code: true, name: true } },
          },
        },
        shipment: { select: { id: true, code: true, suratJalanCode: true, status: true } },
        _count: { select: { items: true, pickingTasks: true, packages: true } },
      },
    }),
    db.deliveryOrder.count({ where }),
  ]);

  return {
    deliveryOrders: rows.map((row) => ({
      id: row.id,
      code: row.code,
      status: row.status,
      warehouse: row.warehouse,
      stagingLocation: row.stagingLocation,
      salesOrder: row.salesOrder,
      shipment: row.shipment,
      itemCount: row._count.items,
      pickingTaskCount: row._count.pickingTasks,
      packageCount: row._count.packages,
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

export async function getDeliveryOrderById(
  actor: AuthenticatedActor,
  id: string,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadDeliveryOrders(actor);

  const row = await db.deliveryOrder.findUnique({
    where: { id },
    include: {
      warehouse: { select: { id: true, code: true, name: true } },
      stagingLocation: { select: { id: true, code: true, name: true, type: true } },
      salesOrder: {
        select: {
          id: true,
          code: true,
          status: true,
          customer: {
            select: { id: true, code: true, name: true, phone: true, address: true },
          },
        },
      },
      createdBy: { select: { id: true, employeeCode: true, fullName: true } },
      checkedBy: { select: { id: true, employeeCode: true, fullName: true } },
      packedBy: { select: { id: true, employeeCode: true, fullName: true } },
      items: {
        orderBy: { createdAt: "asc" },
        include: {
          product: { select: { id: true, sku: true, name: true, baseUom: true } },
        },
      },
      pickingTasks: {
        orderBy: [{ status: "asc" }, { code: "asc" }],
        include: {
          product: { select: { id: true, sku: true, name: true, baseUom: true } },
          fromLocation: { select: { id: true, code: true, name: true } },
          toLocation: { select: { id: true, code: true, name: true } },
          pickedBy: { select: { id: true, employeeCode: true, fullName: true } },
        },
      },
      packages: {
        orderBy: { createdAt: "asc" },
        include: {
          packedBy: { select: { id: true, employeeCode: true, fullName: true } },
          items: {
            include: {
              product: { select: { id: true, sku: true, name: true, baseUom: true } },
            },
          },
        },
      },
      shipment: {
        select: {
          id: true,
          code: true,
          suratJalanCode: true,
          status: true,
          dispatchedAt: true,
        },
      },
    },
  });

  if (!row) {
    throw notFoundError("Delivery Order tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, row.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang Delivery Order ini.");
  }

  return {
    id: row.id,
    code: row.code,
    status: row.status,
    notes: row.notes,
    warehouse: row.warehouse,
    stagingLocation: row.stagingLocation,
    salesOrder: row.salesOrder,
    createdBy: row.createdBy,
    checkedBy: row.checkedBy,
    checkedAt: row.checkedAt,
    packedBy: row.packedBy,
    packedAt: row.packedAt,
    dispatchedAt: row.dispatchedAt,
    cancelledAt: row.cancelledAt,
    createdAt: row.createdAt,
    shipment: row.shipment,
    items: row.items.map((it) => ({
      id: it.id,
      salesOrderItemId: it.salesOrderItemId,
      product: it.product,
      requestedBaseQty: decimalToNumber(it.requestedBaseQty),
      pickedBaseQty: decimalToNumber(it.pickedBaseQty),
      checkedBaseQty: decimalToNumber(it.checkedBaseQty),
      packedBaseQty: decimalToNumber(it.packedBaseQty),
      dispatchedBaseQty: decimalToNumber(it.dispatchedBaseQty),
    })),
    pickingTasks: row.pickingTasks.map((t) => ({
      id: t.id,
      code: t.code,
      status: t.status,
      product: t.product,
      fromLocation: t.fromLocation,
      toLocation: t.toLocation,
      requiredBaseQty: decimalToNumber(t.requiredBaseQty),
      pickedBaseQty: decimalToNumber(t.pickedBaseQty),
      pickedBy: t.pickedBy,
      pickedAt: t.pickedAt,
    })),
    packages: row.packages.map((pkg) => ({
      id: pkg.id,
      code: pkg.code,
      weightKg: decimalToNumber(pkg.weightKg),
      lengthCm: pkg.lengthCm !== null ? decimalToNumber(pkg.lengthCm) : null,
      widthCm: pkg.widthCm !== null ? decimalToNumber(pkg.widthCm) : null,
      heightCm: pkg.heightCm !== null ? decimalToNumber(pkg.heightCm) : null,
      notes: pkg.notes,
      packedBy: pkg.packedBy,
      verifiedAt: pkg.verifiedAt,
      createdAt: pkg.createdAt,
      items: pkg.items.map((pi) => ({
        id: pi.id,
        deliveryOrderItemId: pi.deliveryOrderItemId,
        product: pi.product,
        qtyBase: decimalToNumber(pi.qtyBase),
      })),
    })),
  };
}

/**
 * Creates a Delivery Order from an APPROVED or PARTIALLY_FULFILLED Sales Order
 * and generates Picking Tasks bound to the SO's ACTIVE InventoryReservations.
 * Supports partial fulfillment and multiple DOs per Sales Order.
 */
export async function createDeliveryOrder(
  actor: AuthenticatedActor,
  rawInput: CreateDeliveryOrderInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = createDeliveryOrderSchema.parse(rawInput);
  assertAuthorized(actor, { permission: "do:manage" });

  // Reject duplicate salesOrderItemId entries in the payload
  const seenSoItemIds = new Set<string>();
  for (const item of input.items) {
    if (seenSoItemIds.has(item.salesOrderItemId)) {
      throw validationError("Baris Sales Order tidak boleh duplikat dalam satu Delivery Order.");
    }
    seenSoItemIds.add(item.salesOrderItemId);
  }

  return db.$transaction(async (tx) => {
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "sales_orders" WHERE "id" = ${input.salesOrderId} FOR UPDATE
      `;
    }

    const so = await tx.salesOrder.findUnique({
      where: { id: input.salesOrderId },
      include: {
        warehouse: { select: { id: true, code: true, timezone: true, isActive: true } },
        items: {
          include: {
            product: { select: { id: true, sku: true, name: true, baseUom: true } },
          },
        },
      },
    });

    if (!so) {
      throw notFoundError("Sales Order tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, so.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang Sales Order ini.");
    }
    if (so.status !== "APPROVED" && so.status !== "PARTIALLY_FULFILLED") {
      throw validationError(
        "Delivery Order hanya dapat dibuat dari Sales Order berstatus APPROVED atau PARTIALLY_FULFILLED.",
      );
    }

    const stagingLocation = await tx.location.findUnique({
      where: { id: input.stagingLocationId },
      select: { id: true, warehouseId: true, type: true, isActive: true },
    });
    if (
      !stagingLocation ||
      stagingLocation.warehouseId !== so.warehouseId ||
      !stagingLocation.isActive ||
      stagingLocation.type !== "STAGING"
    ) {
      throw validationError(
        "Lokasi staging tidak valid atau bukan lokasi STAGING aktif pada gudang ini.",
      );
    }

    const soItemMap = new Map(so.items.map((i) => [i.id, i]));
    const soItemIds = so.items.map((i) => i.id);

    // Lock active reservations for this SO's items in deterministic order so
    // concurrent reserve/release/DO operations cannot race on reservation balances.
    if (
      soItemIds.length > 0 &&
      "$queryRaw" in tx &&
      typeof tx.$queryRaw === "function"
    ) {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "inventory_reservations"
        WHERE "reference_type" = 'SALES_ORDER_ITEM'
          AND "reference_id" = ANY(${soItemIds}::text[])
          AND "status" = 'ACTIVE'
        ORDER BY "id" ASC
        FOR UPDATE
      `;
    }

    // Fetch active reservations and already-assigned open picking tasks to compute
    // unallocated reserved stock per reservation accurately.
    const [activeReservations, openPickingTasks] = await Promise.all([
      tx.inventoryReservation.findMany({
        where: {
          referenceType: "SALES_ORDER_ITEM",
          referenceId: { in: soItemIds },
          status: "ACTIVE",
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      }),
      tx.pickingTask.findMany({
        where: {
          deliveryOrder: {
            salesOrderId: so.id,
            status: { not: "CANCELLED" },
          },
          status: { in: ["PENDING", "IN_PROGRESS"] },
        },
        select: {
          reservationId: true,
          requiredBaseQty: true,
          pickedBaseQty: true,
        },
      }),
    ]);

    const allocatedByReservation = new Map<string, number>();
    for (const task of openPickingTasks) {
      if (!task.reservationId) continue;
      const openRemaining = roundQty(
        Math.max(
          0,
          decimalToNumber(task.requiredBaseQty) -
            decimalToNumber(task.pickedBaseQty),
        ),
      );
      allocatedByReservation.set(
        task.reservationId,
        roundQty((allocatedByReservation.get(task.reservationId) ?? 0) + openRemaining),
      );
    }

    const freeResPoolBySoItem = new Map<
      string,
      Array<{ reservationId: string; locationId: string; freeQty: number }>
    >();

    for (const res of activeReservations) {
      const freeQty = roundQty(
        Math.max(
          0,
          decimalToNumber(res.qty) - (allocatedByReservation.get(res.id) ?? 0),
        ),
      );
      if (freeQty <= 0) continue;
      const list = freeResPoolBySoItem.get(res.referenceId) ?? [];
      list.push({
        reservationId: res.id,
        locationId: res.locationId,
        freeQty,
      });
      freeResPoolBySoItem.set(res.referenceId, list);
    }

    const plannedItems: Array<{
      salesOrderItemId: string;
      productId: string;
      requestedBaseQty: number;
      tasks: Array<{
        reservationId: string;
        fromLocationId: string;
        qty: number;
      }>;
    }> = [];

    for (const reqItem of input.items) {
      const soItem = soItemMap.get(reqItem.salesOrderItemId);
      if (!soItem) {
        throw validationError("Baris produk tidak termasuk dalam Sales Order ini.");
      }

      const requestedQty = roundQty(reqItem.requestedBaseQty);
      assertValidQtyForUom(requestedQty, soItem.product.baseUom, "Jumlah Delivery Order");

      const pool = freeResPoolBySoItem.get(soItem.id) ?? [];
      const totalFreeReserved = roundQty(
        pool.reduce((acc, r) => acc + r.freeQty, 0),
      );

      if (requestedQty > totalFreeReserved) {
        throw validationError(
          `Jumlah Delivery Order untuk ${soItem.product.sku} (${requestedQty}) melebihi stok reservasi yang belum dialokasikan (${totalFreeReserved}).`,
        );
      }

      let remaining = requestedQty;
      const tasks: Array<{
        reservationId: string;
        fromLocationId: string;
        qty: number;
      }> = [];

      for (const slot of pool) {
        if (remaining <= 0) break;
        if (slot.freeQty <= 0) continue;
        const take = roundQty(Math.min(remaining, slot.freeQty));
        slot.freeQty = roundQty(slot.freeQty - take);
        remaining = roundQty(remaining - take);
        tasks.push({
          reservationId: slot.reservationId,
          fromLocationId: slot.locationId,
          qty: take,
        });
      }

      plannedItems.push({
        salesOrderItemId: soItem.id,
        productId: soItem.productId,
        requestedBaseQty: requestedQty,
        tasks,
      });
    }

    const doSeq = await nextDocumentCode(
      {
        warehouseId: so.warehouse.id,
        warehouseCode: so.warehouse.code,
        prefix: "DO",
        timeZone: so.warehouse.timezone,
      },
      tx,
    );

    const createdDo = await tx.deliveryOrder.create({
      data: {
        code: doSeq.code,
        warehouseId: so.warehouseId,
        salesOrderId: so.id,
        stagingLocationId: stagingLocation.id,
        status: "OPEN",
        notes: input.notes || null,
        createdById: actor.userId,
      },
      select: { id: true, code: true, status: true, warehouseId: true },
    });

    let pickingTaskCount = 0;

    for (const plan of plannedItems) {
      const doItem = await tx.deliveryOrderItem.create({
        data: {
          deliveryOrderId: createdDo.id,
          salesOrderItemId: plan.salesOrderItemId,
          productId: plan.productId,
          requestedBaseQty: plan.requestedBaseQty,
        },
        select: { id: true },
      });

      for (const taskPlan of plan.tasks) {
        const pckSeq = await nextDocumentCode(
          {
            warehouseId: so.warehouse.id,
            warehouseCode: so.warehouse.code,
            prefix: "PCK",
            timeZone: so.warehouse.timezone,
          },
          tx,
        );

        await tx.pickingTask.create({
          data: {
            code: pckSeq.code,
            warehouseId: so.warehouseId,
            deliveryOrderId: createdDo.id,
            deliveryOrderItemId: doItem.id,
            productId: plan.productId,
            fromLocationId: taskPlan.fromLocationId,
            toLocationId: stagingLocation.id,
            reservationId: taskPlan.reservationId,
            requiredBaseQty: taskPlan.qty,
            status: "PENDING",
          },
        });
        pickingTaskCount += 1;
      }
    }

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "DELIVERY_ORDER_CREATED",
        entityType: "DeliveryOrder",
        entityId: createdDo.id,
        warehouseId: so.warehouseId,
        after: {
          code: createdDo.code,
          salesOrderId: so.id,
          itemCount: plannedItems.length,
          pickingTaskCount,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return { ...createdDo, pickingTaskCount };
  });
}

export async function cancelDeliveryOrder(
  actor: AuthenticatedActor,
  id: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "do:manage" });

  return db.$transaction(async (tx) => {
    await lockDeliveryOrderRow(tx, id);

    const existing = await tx.deliveryOrder.findUnique({
      where: { id },
      include: {
        items: { select: { pickedBaseQty: true } },
      },
    });

    if (!existing) {
      throw notFoundError("Delivery Order tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, existing.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang Delivery Order ini.");
    }
    if (existing.status !== "OPEN") {
      throw validationError(
        "Hanya Delivery Order berstatus OPEN (belum mulai picking) yang dapat dibatalkan.",
      );
    }
    if (existing.items.some((i) => decimalToNumber(i.pickedBaseQty) > 0)) {
      throw validationError(
        "Delivery Order yang sudah memiliki barang dipick tidak dapat dibatalkan.",
      );
    }

    await tx.pickingTask.updateMany({
      where: { deliveryOrderId: id, status: "PENDING" },
      data: { status: "CANCELLED" },
    });

    const updated = await tx.deliveryOrder.update({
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
        action: "DELIVERY_ORDER_CANCELLED",
        entityType: "DeliveryOrder",
        entityId: updated.id,
        warehouseId: existing.warehouseId,
        before: { status: existing.status },
        after: { status: updated.status },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return updated;
  });
}

/**
 * Verifies picked quantities on a Delivery Order (Checking step).
 * Required before packing can pack those items (cannot bypass verification).
 */
export async function verifyDeliveryOrderChecking(
  actor: AuthenticatedActor,
  id: string,
  rawInput: VerifyCheckingInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = verifyCheckingSchema.parse(rawInput);
  assertAuthorized(actor, { permission: "checking:verify" });

  return db.$transaction(async (tx) => {
    await lockDeliveryOrderRow(tx, id);

    const existing = await tx.deliveryOrder.findUnique({
      where: { id },
      include: {
        items: {
          include: {
            product: { select: { sku: true, baseUom: true } },
          },
        },
      },
    });

    if (!existing) {
      throw notFoundError("Delivery Order tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, existing.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang Delivery Order ini.");
    }
    if (existing.status !== "PICKED" && existing.status !== "CHECKING") {
      throw validationError(
        "Verifikasi barang hanya dapat dilakukan pada Delivery Order berstatus PICKED atau CHECKING.",
      );
    }

    const itemMap = new Map(existing.items.map((i) => [i.id, i]));
    const seenItemIds = new Set<string>();
    let totalChecked = 0;

    for (const checkItem of input.items) {
      if (seenItemIds.has(checkItem.deliveryOrderItemId)) {
        throw validationError(
          "Baris produk tidak boleh diduplikasi dalam satu verifikasi.",
        );
      }
      seenItemIds.add(checkItem.deliveryOrderItemId);

      const doItem = itemMap.get(checkItem.deliveryOrderItemId);
      if (!doItem) {
        throw validationError("Baris produk tidak ditemukan pada Delivery Order ini.");
      }

      const checkedQty = roundQty(checkItem.checkedBaseQty);
      if (checkedQty > 0) {
        assertValidQtyForUom(checkedQty, doItem.product.baseUom, "Jumlah verifikasi");
      }

      const pickedQty = decimalToNumber(doItem.pickedBaseQty);
      const packedQty = decimalToNumber(doItem.packedBaseQty);
      if (checkedQty > pickedQty) {
        throw validationError(
          `Jumlah verifikasi untuk ${doItem.product.sku} (${checkedQty}) melebihi jumlah hasil picking (${pickedQty}).`,
        );
      }
      if (checkedQty < packedQty) {
        throw validationError(
          `Jumlah verifikasi untuk ${doItem.product.sku} (${checkedQty}) tidak boleh kurang dari jumlah yang sudah dikemas (${packedQty}).`,
        );
      }

      totalChecked = roundQty(totalChecked + checkedQty);

      await tx.deliveryOrderItem.update({
        where: { id: doItem.id },
        data: { checkedBaseQty: checkedQty },
      });
    }

    if (existing.status === "PICKED" && totalChecked <= 0) {
      throw validationError(
        "Minimal satu produk harus diverifikasi (> 0) sebelum melanjutkan ke tahap CHECKING.",
      );
    }

    const updated = await tx.deliveryOrder.update({
      where: { id },
      data: {
        status: "CHECKING",
        checkedById: actor.userId,
        checkedAt: new Date(),
      },
      select: { id: true, code: true, status: true, checkedAt: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "DELIVERY_ORDER_CHECKED",
        entityType: "DeliveryOrder",
        entityId: updated.id,
        warehouseId: existing.warehouseId,
        after: {
          status: updated.status,
          verifiedItemCount: input.items.length,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return updated;
  });
}

/**
 * Packs verified (checked) items into a Package with weight & dimensions.
 * Generates a unique scannable PKG-{WH}-{YYYYMM}-{0001} barcode.
 */
export async function createDeliveryOrderPackage(
  actor: AuthenticatedActor,
  id: string,
  rawInput: CreatePackageInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = createPackageSchema.parse(rawInput);
  assertAuthorized(actor, { permission: "packing:execute" });

  return db.$transaction(async (tx) => {
    await lockDeliveryOrderRow(tx, id);

    const existing = await tx.deliveryOrder.findUnique({
      where: { id },
      include: {
        warehouse: { select: { id: true, code: true, timezone: true } },
        items: {
          include: {
            product: { select: { sku: true, baseUom: true } },
          },
        },
      },
    });

    if (!existing) {
      throw notFoundError("Delivery Order tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, existing.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang Delivery Order ini.");
    }
    if (existing.status !== "CHECKING") {
      throw validationError(
        "Pengemasan hanya dapat dilakukan setelah verifikasi barang (status CHECKING).",
      );
    }

    const itemMap = new Map(existing.items.map((i) => [i.id, i]));
    const seenIds = new Set<string>();
    const pkgItemsToCreate: Array<{
      deliveryOrderItemId: string;
      productId: string;
      qtyBase: number;
    }> = [];

    for (const pi of input.items) {
      if (seenIds.has(pi.deliveryOrderItemId)) {
        throw validationError("Baris produk duplikat dalam satu paket.");
      }
      seenIds.add(pi.deliveryOrderItemId);

      const doItem = itemMap.get(pi.deliveryOrderItemId);
      if (!doItem) {
        throw validationError("Baris produk tidak ditemukan pada Delivery Order ini.");
      }

      const qty = roundQty(pi.qtyBase);
      assertValidQtyForUom(qty, doItem.product.baseUom, "Jumlah kemas");

      const checkedQty = decimalToNumber(doItem.checkedBaseQty);
      const packedQty = decimalToNumber(doItem.packedBaseQty);
      const remainingToPack = roundQty(checkedQty - packedQty);

      if (qty > remainingToPack) {
        throw validationError(
          `Jumlah kemas untuk ${doItem.product.sku} (${qty}) melebihi jumlah terverifikasi yang belum dikemas (${remainingToPack}).`,
        );
      }

      pkgItemsToCreate.push({
        deliveryOrderItemId: doItem.id,
        productId: doItem.productId,
        qtyBase: qty,
      });
    }

    const pkgSeq = await nextDocumentCode(
      {
        warehouseId: existing.warehouse.id,
        warehouseCode: existing.warehouse.code,
        prefix: "PKG",
        timeZone: existing.warehouse.timezone,
      },
      tx,
    );

    const pkg = await tx.package.create({
      data: {
        code: pkgSeq.code,
        warehouseId: existing.warehouseId,
        deliveryOrderId: existing.id,
        weightKg: input.weightKg,
        lengthCm: input.lengthCm ?? null,
        widthCm: input.widthCm ?? null,
        heightCm: input.heightCm ?? null,
        notes: input.notes || null,
        packedById: actor.userId,
        items: {
          create: pkgItemsToCreate,
        },
      },
      select: { id: true, code: true, weightKg: true, createdAt: true },
    });

    for (const pi of pkgItemsToCreate) {
      await tx.deliveryOrderItem.update({
        where: { id: pi.deliveryOrderItemId },
        data: { packedBaseQty: { increment: pi.qtyBase } },
      });
    }

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "PACKAGE_CREATED",
        entityType: "Package",
        entityId: pkg.id,
        warehouseId: existing.warehouseId,
        after: {
          code: pkg.code,
          deliveryOrderId: existing.id,
          weightKg: input.weightKg,
          itemCount: pkgItemsToCreate.length,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return pkg;
  });
}

/**
 * Completes packing on a Delivery Order once all picked items are verified and packed.
 * Transitions DO status CHECKING -> PACKED (ready for Shipment & Dispatch).
 */
export async function completeDeliveryOrderPacking(
  actor: AuthenticatedActor,
  id: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "packing:execute" });

  return db.$transaction(async (tx) => {
    await lockDeliveryOrderRow(tx, id);

    const existing = await tx.deliveryOrder.findUnique({
      where: { id },
      include: {
        items: {
          include: {
            product: { select: { sku: true } },
          },
        },
        _count: { select: { packages: true } },
      },
    });

    if (!existing) {
      throw notFoundError("Delivery Order tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, existing.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang Delivery Order ini.");
    }
    if (existing.status !== "CHECKING") {
      throw validationError(
        "Selesaikan pengemasan hanya dapat dilakukan pada Delivery Order berstatus CHECKING.",
      );
    }
    if (existing._count.packages === 0) {
      throw validationError(
        "Minimal 1 paket harus dibuat sebelum menyelesaikan pengemasan.",
      );
    }

    for (const item of existing.items) {
      const picked = decimalToNumber(item.pickedBaseQty);
      const checked = decimalToNumber(item.checkedBaseQty);
      const packed = decimalToNumber(item.packedBaseQty);
      if (checked < picked) {
        throw validationError(
          `Produk ${item.product.sku} belum diverifikasi sepenuhnya (${checked}/${picked}).`,
        );
      }
      if (packed < checked) {
        throw validationError(
          `Produk ${item.product.sku} belum dikemas sepenuhnya (${packed}/${checked}).`,
        );
      }
    }

    const updated = await tx.deliveryOrder.update({
      where: { id },
      data: {
        status: "PACKED",
        packedById: actor.userId,
        packedAt: new Date(),
      },
      select: { id: true, code: true, status: true, packedAt: true },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "DELIVERY_ORDER_PACKED",
        entityType: "DeliveryOrder",
        entityId: updated.id,
        warehouseId: existing.warehouseId,
        before: { status: existing.status },
        after: { status: updated.status, packageCount: existing._count.packages },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return updated;
  });
}

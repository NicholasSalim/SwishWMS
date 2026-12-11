import type { Prisma, PrismaClient } from "@prisma/client";
import {
  forbiddenError,
  notFoundError,
  validationError,
} from "@/lib/errors";
import { assertValidQtyForUom } from "@/lib/uom";
import { prisma as defaultPrisma } from "@/server/db/prisma";
import type { RequestMeta } from "@/server/http/route";
import {
  consumeReservation,
  decimalToNumber,
  roundQty,
  transferInventory,
} from "@/server/modules/inventory/inventory.service";
import { writeAuditLog } from "@/server/security/audit";
import {
  assertAuthorized,
  hasPermission,
  hasWarehouseAccess,
  type AuthenticatedActor,
} from "@/server/security/rbac";
import {
  confirmPickingTaskSchema,
  type ConfirmPickingTaskInput,
  type ListPickingTasksQuery,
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

function assertCanReadPicking(actor: AuthenticatedActor) {
  if (
    !hasPermission(actor, "picking:execute") &&
    !hasPermission(actor, "do:manage") &&
    !hasPermission(actor, "so:read")
  ) {
    throw forbiddenError("Anda tidak memiliki izin untuk melihat tugas picking.");
  }
}

export async function listPickingTasks(
  actor: AuthenticatedActor,
  query: Partial<ListPickingTasksQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadPicking(actor);

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));

  if (allowedWarehouseIds.length === 0) {
    return {
      pickingTasks: [],
      pagination: { page, pageSize, total: 0, totalPages: 1 },
    };
  }

  const where: Prisma.PickingTaskWhereInput = {
    warehouseId: { in: allowedWarehouseIds },
    ...(query.deliveryOrderId ? { deliveryOrderId: query.deliveryOrderId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { code: { contains: query.search, mode: "insensitive" } },
            { deliveryOrder: { code: { contains: query.search, mode: "insensitive" } } },
            { product: { sku: { contains: query.search, mode: "insensitive" } } },
            { product: { name: { contains: query.search, mode: "insensitive" } } },
            { fromLocation: { code: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.pickingTask.findMany({
      where,
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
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
                code: true,
                customer: { select: { name: true } },
              },
            },
          },
        },
        product: { select: { id: true, sku: true, name: true, baseUom: true } },
        fromLocation: { select: { id: true, code: true, name: true } },
        toLocation: { select: { id: true, code: true, name: true } },
        pickedBy: { select: { id: true, employeeCode: true, fullName: true } },
      },
    }),
    db.pickingTask.count({ where }),
  ]);

  return {
    pickingTasks: rows.map((row) => ({
      id: row.id,
      code: row.code,
      status: row.status,
      warehouse: row.warehouse,
      deliveryOrder: row.deliveryOrder,
      product: row.product,
      fromLocation: row.fromLocation,
      toLocation: row.toLocation,
      requiredBaseQty: decimalToNumber(row.requiredBaseQty),
      pickedBaseQty: decimalToNumber(row.pickedBaseQty),
      pickedBy: row.pickedBy,
      pickedAt: row.pickedAt,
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

export async function getPickingTaskById(
  actor: AuthenticatedActor,
  id: string,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadPicking(actor);

  const task = await db.pickingTask.findUnique({
    where: { id },
    include: {
      warehouse: { select: { id: true, code: true, name: true } },
      deliveryOrder: {
        select: {
          id: true,
          code: true,
          status: true,
          salesOrder: {
            select: {
              id: true,
              code: true,
              customer: { select: { code: true, name: true } },
            },
          },
        },
      },
      product: { select: { id: true, sku: true, name: true, baseUom: true } },
      fromLocation: { select: { id: true, code: true, name: true, type: true } },
      toLocation: { select: { id: true, code: true, name: true, type: true } },
      pickedBy: { select: { id: true, employeeCode: true, fullName: true } },
    },
  });

  if (!task) {
    throw notFoundError("Tugas picking tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, task.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang tugas picking ini.");
  }

  return {
    id: task.id,
    code: task.code,
    status: task.status,
    notes: task.notes,
    warehouse: task.warehouse,
    deliveryOrder: task.deliveryOrder,
    product: task.product,
    fromLocation: task.fromLocation,
    toLocation: task.toLocation,
    requiredBaseQty: decimalToNumber(task.requiredBaseQty),
    pickedBaseQty: decimalToNumber(task.pickedBaseQty),
    remainingBaseQty: roundQty(
      Math.max(
        0,
        decimalToNumber(task.requiredBaseQty) -
          decimalToNumber(task.pickedBaseQty),
      ),
    ),
    pickedBy: task.pickedBy,
    pickedAt: task.pickedAt,
    createdAt: task.createdAt,
  };
}

/**
 * Confirms a Picking Task: validates product, source location, task, and quantity;
 * consumes the linked InventoryReservation; and transfers stock via PICK_STAGE
 * from STORAGE (AVAILABLE) to STAGING (STAGED). Physical stock stays on-hand in STAGED.
 */
export async function confirmPickingTask(
  actor: AuthenticatedActor,
  id: string,
  rawInput: ConfirmPickingTaskInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = confirmPickingTaskSchema.parse(rawInput);
  assertAuthorized(actor, { permission: "picking:execute" });

  return db.$transaction(async (tx) => {
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "picking_tasks" WHERE "id" = ${id} FOR UPDATE
      `;
    }

    const task = await tx.pickingTask.findUnique({
      where: { id },
      include: {
        product: { select: { id: true, sku: true, name: true, baseUom: true } },
        fromLocation: { select: { id: true, code: true } },
        deliveryOrderItem: {
          select: { id: true, salesOrderItemId: true },
        },
        deliveryOrder: {
          select: { id: true, code: true, status: true },
        },
      },
    });

    if (!task) {
      throw notFoundError("Tugas picking tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, task.warehouseId)) {
      throw forbiddenError("Anda tidak memiliki akses ke gudang tugas picking ini.");
    }
    if (task.status !== "PENDING" && task.status !== "IN_PROGRESS") {
      throw validationError(
        "Tugas picking ini sudah selesai atau dibatalkan.",
      );
    }
    if (
      task.deliveryOrder.status !== "OPEN" &&
      task.deliveryOrder.status !== "PICKING"
    ) {
      throw validationError(
        "Delivery Order induk tidak lagi berada pada tahap OPEN atau PICKING.",
      );
    }
    if (
      task.assignedToId &&
      task.assignedToId !== actor.userId &&
      !hasPermission(actor, "do:manage")
    ) {
      throw forbiddenError(
        "Tugas picking ini ditugaskan ke operator lain.",
      );
    }

    if (
      input.scannedLocationCode.trim().toUpperCase() !==
      task.fromLocation.code.toUpperCase()
    ) {
      throw validationError(
        `Lokasi yang dipindai (${input.scannedLocationCode}) tidak sesuai dengan lokasi sumber tugas picking (${task.fromLocation.code}).`,
      );
    }

    if (input.scannedProductId !== task.productId) {
      throw validationError(
        `Produk yang dipindai tidak sesuai dengan produk tugas picking (${task.product.sku}).`,
      );
    }

    // Lock parent DeliveryOrder and SalesOrderItem rows to prevent concurrent lost updates
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "delivery_orders" WHERE "id" = ${task.deliveryOrderId} FOR UPDATE
      `;
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "sales_order_items" WHERE "id" = ${task.deliveryOrderItem.salesOrderItemId} FOR UPDATE
      `;
    }

    const pickedQty = roundQty(input.pickedQty);
    assertValidQtyForUom(pickedQty, task.product.baseUom, "Jumlah picking");

    const requiredQty = decimalToNumber(task.requiredBaseQty);
    const alreadyPicked = decimalToNumber(task.pickedBaseQty);
    const remaining = roundQty(requiredQty - alreadyPicked);

    if (pickedQty > remaining) {
      throw validationError(
        `Jumlah picking (${pickedQty}) melebihi sisa kebutuhan tugas (${remaining} ${task.product.baseUom}).`,
      );
    }

    // 1. Consume linked reservation so qtyReserved is freed atomically before PICK_STAGE transfer
    if (task.reservationId) {
      await consumeReservation(task.reservationId, pickedQty, tx);
    }

    // 2. Transfer AVAILABLE stock at STORAGE bin -> STAGED stock at STAGING location
    const movementSeqKey = `pick:${task.id}:${alreadyPicked}:${pickedQty}`;
    await transferInventory(
      {
        warehouseId: task.warehouseId,
        fromLocationId: task.fromLocationId,
        toLocationId: task.toLocationId,
        productId: task.productId,
        fromStatus: "AVAILABLE",
        toStatus: "STAGED",
        qty: pickedQty,
        movementType: "PICK_STAGE",
        referenceType: "PICKING_TASK",
        referenceId: task.id,
        referenceCode: task.code,
        idempotencyKey: movementSeqKey,
        reason: `Picking ${task.code} untuk ${task.deliveryOrder.code}`,
        actorId: actor.userId,
      },
      tx,
    );

    const nextPicked = roundQty(alreadyPicked + pickedQty);
    const nextTaskStatus = nextPicked >= requiredQty ? "COMPLETED" : "IN_PROGRESS";

    const updatedTask = await tx.pickingTask.update({
      where: { id: task.id },
      data: {
        pickedBaseQty: nextPicked,
        status: nextTaskStatus,
        pickedById: actor.userId,
        pickedAt: new Date(),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      },
      select: {
        id: true,
        code: true,
        status: true,
        pickedBaseQty: true,
        requiredBaseQty: true,
      },
    });

    // 3. Update DeliveryOrderItem.pickedBaseQty and decrement SalesOrderItem.reservedBaseQty
    await tx.deliveryOrderItem.update({
      where: { id: task.deliveryOrderItemId },
      data: { pickedBaseQty: { increment: pickedQty } },
    });

    const soItem = await tx.salesOrderItem.findUnique({
      where: { id: task.deliveryOrderItem.salesOrderItemId },
      select: { id: true, reservedBaseQty: true },
    });
    if (soItem) {
      const nextSoReserved = roundQty(
        Math.max(0, decimalToNumber(soItem.reservedBaseQty) - pickedQty),
      );
      await tx.salesOrderItem.update({
        where: { id: soItem.id },
        data: { reservedBaseQty: nextSoReserved },
      });
    }

    // 4. Advance DeliveryOrder status (PICKING or PICKED if all tasks completed)
    const remainingOpenTasks = await tx.pickingTask.count({
      where: {
        deliveryOrderId: task.deliveryOrderId,
        status: { in: ["PENDING", "IN_PROGRESS"] },
      },
    });

    const nextDoStatus = remainingOpenTasks === 0 ? "PICKED" : "PICKING";
    await tx.deliveryOrder.update({
      where: { id: task.deliveryOrderId },
      data: { status: nextDoStatus },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "PICKING_TASK_CONFIRMED",
        entityType: "PickingTask",
        entityId: task.id,
        warehouseId: task.warehouseId,
        after: {
          code: task.code,
          pickedQty,
          nextPicked,
          status: nextTaskStatus,
          deliveryOrderStatus: nextDoStatus,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return {
      pickingTask: {
        id: updatedTask.id,
        code: updatedTask.code,
        status: updatedTask.status,
        pickedBaseQty: decimalToNumber(updatedTask.pickedBaseQty),
        requiredBaseQty: decimalToNumber(updatedTask.requiredBaseQty),
      },
      deliveryOrderStatus: nextDoStatus,
    };
  });
}

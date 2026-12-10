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
  confirmPutawaySchema,
  type ConfirmPutawayInput,
  type ListPutawayTasksQuery,
} from "./putaway.schema";

function assertCanReadPutaway(actor: AuthenticatedActor): void {
  if (
    !hasPermission(actor, "putaway:execute") &&
    !hasPermission(actor, "inventory:read") &&
    !hasPermission(actor, "po:read") &&
    !hasPermission(actor, "receiving:execute")
  ) {
    throw forbiddenError("Anda tidak memiliki izin untuk melihat tugas putaway.");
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

export async function listPutawayTasks(
  actor: AuthenticatedActor,
  query: Partial<ListPutawayTasksQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadPutaway(actor);

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));

  if (allowedWarehouseIds.length === 0) {
    return {
      tasks: [],
      pagination: { page, pageSize, total: 0, totalPages: 1 },
    };
  }

  const where: Prisma.PutawayTaskWhereInput = {
    warehouseId: { in: allowedWarehouseIds },
    ...(query.status ? { status: query.status } : {}),
    ...(query.search
      ? {
          OR: [
            { code: { contains: query.search, mode: "insensitive" } },
            { grn: { code: { contains: query.search, mode: "insensitive" } } },
            { product: { sku: { contains: query.search, mode: "insensitive" } } },
            { product: { name: { contains: query.search, mode: "insensitive" } } },
            {
              fromLocation: {
                code: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              toLocation: {
                code: { contains: query.search, mode: "insensitive" },
              },
            },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.putawayTask.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        grn: { select: { id: true, code: true } },
        product: { select: { id: true, sku: true, name: true, baseUom: true } },
        fromLocation: { select: { id: true, code: true, name: true } },
        toLocation: { select: { id: true, code: true, name: true } },
        completedBy: { select: { id: true, employeeCode: true, fullName: true } },
      },
    }),
    db.putawayTask.count({ where }),
  ]);

  return {
    tasks: rows.map((row) => ({
      id: row.id,
      code: row.code,
      status: row.status,
      warehouse: row.warehouse,
      grn: row.grn,
      product: row.product,
      fromLocation: row.fromLocation,
      toLocation: row.toLocation,
      expectedQty: decimalToNumber(row.expectedQty),
      putawayQty: decimalToNumber(row.putawayQty),
      completedBy: row.completedBy,
      completedAt: row.completedAt,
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

export async function getPutawayTaskById(
  actor: AuthenticatedActor,
  id: string,
  db: PrismaClient = defaultPrisma,
) {
  assertCanReadPutaway(actor);

  const task = await db.putawayTask.findUnique({
    where: { id },
    include: {
      warehouse: { select: { id: true, code: true, name: true } },
      grn: { select: { id: true, code: true } },
      product: {
        select: {
          id: true,
          sku: true,
          name: true,
          baseUom: true,
          barcodes: { select: { code: true, isPrimary: true } },
        },
      },
      fromLocation: { select: { id: true, code: true, name: true } },
      toLocation: { select: { id: true, code: true, name: true } },
      completedBy: { select: { id: true, employeeCode: true, fullName: true } },
    },
  });

  if (!task) {
    throw notFoundError("Tugas putaway tidak ditemukan.");
  }
  if (!hasWarehouseAccess(actor, task.warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang tugas putaway ini.");
  }

  const storageLocations = await db.location.findMany({
    where: {
      warehouseId: task.warehouseId,
      type: "STORAGE",
      isActive: true,
    },
    orderBy: { code: "asc" },
    take: 500,
    select: { id: true, code: true, name: true, level: true },
  });

  return {
    id: task.id,
    code: task.code,
    status: task.status,
    notes: task.notes,
    warehouse: task.warehouse,
    grn: task.grn,
    product: task.product,
    fromLocation: task.fromLocation,
    toLocation: task.toLocation,
    expectedQty: decimalToNumber(task.expectedQty),
    putawayQty: decimalToNumber(task.putawayQty),
    completedBy: task.completedBy,
    completedAt: task.completedAt,
    createdAt: task.createdAt,
    storageLocations,
  };
}

/**
 * Atomically completes a PutawayTask by transferring AVAILABLE stock from the
 * RECEIVING location to the confirmed STORAGE bin via `transferInventory`.
 * Idempotent if already COMPLETED and protected by a row-level lock.
 */
export async function confirmPutawayTask(
  actor: AuthenticatedActor,
  id: string,
  rawInput: ConfirmPutawayInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  const input = confirmPutawaySchema.parse(rawInput);
  assertAuthorized(actor, { permission: "putaway:execute" });

  return db.$transaction(async (tx) => {
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "putaway_tasks" WHERE "id" = ${id} FOR UPDATE
      `;
    }

    const task = await tx.putawayTask.findUnique({
      where: { id },
      include: {
        product: { select: { baseUom: true } },
      },
    });

    if (!task) {
      throw notFoundError("Tugas putaway tidak ditemukan.");
    }
    if (!hasWarehouseAccess(actor, task.warehouseId)) {
      throw forbiddenError(
        "Anda tidak memiliki akses ke gudang tugas putaway ini.",
      );
    }

    if (task.status === "COMPLETED") {
      return { task, duplicated: true as const };
    }

    if (task.status !== "PENDING" && task.status !== "IN_PROGRESS") {
      throw validationError(
        "Tugas putaway yang dibatalkan tidak dapat dikonfirmasi.",
      );
    }

    const expectedQty = decimalToNumber(task.expectedQty);
    const alreadyPutaway = decimalToNumber(task.putawayQty);
    const remainingQty = roundQty(Math.max(0, expectedQty - alreadyPutaway));
    const qty = roundQty(input.qty);
    assertValidQtyForUom(qty, task.product?.baseUom ?? "PCS", "Jumlah putaway");
    if (qty > remainingQty) {
      throw validationError(
        `Jumlah putaway (${qty}) tidak boleh melebihi sisa tugas (${remainingQty}).`,
      );
    }

    const destLocation = await tx.location.findUnique({
      where: { id: input.toLocationId },
      select: { id: true, warehouseId: true, type: true, isActive: true },
    });
    if (
      !destLocation ||
      destLocation.warehouseId !== task.warehouseId ||
      !destLocation.isActive ||
      destLocation.type !== "STORAGE"
    ) {
      throw validationError(
        "Lokasi tujuan putaway harus berupa lokasi aktif bertipe STORAGE di gudang yang sama.",
      );
    }

    const nextPutawayQty = roundQty(alreadyPutaway + qty);
    const isCompleted = nextPutawayQty >= expectedQty;

    await transferInventory(
      {
        warehouseId: task.warehouseId,
        fromLocationId: task.fromLocationId,
        toLocationId: destLocation.id,
        productId: task.productId,
        fromStatus: "AVAILABLE",
        toStatus: "AVAILABLE",
        qty,
        movementType: "PUTAWAY",
        referenceType: "PUTAWAY_TASK",
        referenceId: task.id,
        referenceCode: task.code,
        idempotencyKey: `putaway:${task.id}:qty:${nextPutawayQty}`,
        reason: input.notes ?? `Putaway ${task.code}`,
        actorId: actor.userId,
      },
      tx,
    );

    const updated = await tx.putawayTask.update({
      where: { id: task.id },
      data: {
        toLocationId: destLocation.id,
        putawayQty: nextPutawayQty,
        status: isCompleted ? "COMPLETED" : "IN_PROGRESS",
        completedById: isCompleted ? actor.userId : task.completedById,
        completedAt: isCompleted ? new Date() : task.completedAt,
        notes: input.notes ?? task.notes,
      },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "PUTAWAY_COMPLETED",
        entityType: "PutawayTask",
        entityId: updated.id,
        warehouseId: task.warehouseId,
        after: {
          code: task.code,
          fromLocationId: task.fromLocationId,
          toLocationId: destLocation.id,
          qty,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );

    return { task: updated, duplicated: false as const };
  });
}

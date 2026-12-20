import type { PrismaClient } from "@prisma/client";
import {
  conflictError,
  forbiddenError,
  notFoundError,
  validationError,
} from "@/lib/errors";
import { prisma as defaultPrisma } from "@/server/db/prisma";
import { buildPaginationMeta, isUniqueConstraintError, normalizePagination } from "@/server/db/utils";
import type { RequestMeta } from "@/server/http/route";
import { writeAuditLog } from "@/server/security/audit";
import {
  assertAuthorized,
  hasPermission,
  type AuthenticatedActor,
} from "@/server/security/rbac";
import type {
  CreateLocationInput,
  CreateWarehouseInput,
  ListLocationsQuery,
  ListWarehousesQuery,
  LocationLevelValue,
  ToggleActiveInput,
  UpdateLocationInput,
  UpdateWarehouseInput,
} from "./warehouse.schema";

export const LOCATION_LEVEL_RANK: Record<LocationLevelValue, number> = {
  ZONE: 0,
  AISLE: 1,
  RACK: 2,
  SHELF: 3,
  BIN: 4,
};

function assertWarehouseReadAccess(
  actor: AuthenticatedActor,
  warehouseId: string,
) {
  assertAuthorized(actor, { permission: "warehouse:read" });
  if (
    !hasPermission(actor, "warehouse:manage") &&
    !actor.warehouseIds.has(warehouseId)
  ) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang ini.");
  }
}

function assertLocationManageAccess(
  actor: AuthenticatedActor,
  warehouseId: string,
) {
  if (hasPermission(actor, "warehouse:manage")) {
    return;
  }
  if (!hasPermission(actor, "location:manage")) {
    throw forbiddenError(
      "Anda tidak memiliki izin untuk mengelola lokasi gudang.",
    );
  }
  if (!actor.warehouseIds.has(warehouseId)) {
    throw forbiddenError("Anda tidak memiliki akses ke gudang ini.");
  }
}

export async function listWarehouses(
  actor: AuthenticatedActor,
  query: Partial<ListWarehousesQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "warehouse:read" });

  const { page, pageSize } = normalizePagination(query);
  const canViewAll = hasPermission(actor, "warehouse:manage");

  const where = {
    ...(!canViewAll ? { id: { in: Array.from(actor.warehouseIds) } } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
    ...(query.search
      ? {
          OR: [
            { code: { contains: query.search, mode: "insensitive" as const } },
            { name: { contains: query.search, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.warehouse.findMany({
      where,
      orderBy: [{ code: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        code: true,
        name: true,
        address: true,
        timezone: true,
        isActive: true,
        createdAt: true,
        _count: {
          select: {
            locations: true,
            users: true,
          },
        },
      },
    }),
    db.warehouse.count({ where }),
  ]);

  return {
    warehouses: rows.map((w) => ({
      id: w.id,
      code: w.code,
      name: w.name,
      address: w.address,
      timezone: w.timezone,
      isActive: w.isActive,
      createdAt: w.createdAt.toISOString(),
      locationsCount: w._count.locations,
      usersCount: w._count.users,
    })),
    pagination: buildPaginationMeta(page, pageSize, total),
  };
}

export async function getWarehouseById(
  actor: AuthenticatedActor,
  warehouseId: string,
  db: PrismaClient = defaultPrisma,
) {
  assertWarehouseReadAccess(actor, warehouseId);

  const w = await db.warehouse.findUnique({
    where: { id: warehouseId },
    select: {
      id: true,
      code: true,
      name: true,
      address: true,
      timezone: true,
      isActive: true,
      createdAt: true,
      _count: {
        select: {
          locations: true,
          users: true,
        },
      },
    },
  });

  if (!w) {
    throw notFoundError("Gudang tidak ditemukan.");
  }

  return {
    id: w.id,
    code: w.code,
    name: w.name,
    address: w.address,
    timezone: w.timezone,
    isActive: w.isActive,
    createdAt: w.createdAt.toISOString(),
    locationsCount: w._count.locations,
    usersCount: w._count.users,
  };
}

export async function createWarehouse(
  actor: AuthenticatedActor,
  input: CreateWarehouseInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "warehouse:manage" });

  const existing = await db.warehouse.findUnique({
    where: { code: input.code },
    select: { id: true },
  });
  if (existing) {
    throw conflictError("Kode gudang tersebut sudah terdaftar.");
  }

  try {
    const created = await db.$transaction(async (tx) => {
      const warehouse = await tx.warehouse.create({
        data: {
          code: input.code,
          name: input.name,
          address: input.address,
          timezone: input.timezone,
          isActive: true,
        },
        select: {
          id: true,
          code: true,
          name: true,
          address: true,
          timezone: true,
          isActive: true,
          createdAt: true,
        },
      });

      await writeAuditLog(
        {
          actorId: actor.userId,
          action: "WAREHOUSE_CREATED",
          entityType: "Warehouse",
          entityId: warehouse.id,
          warehouseId: warehouse.id,
          after: {
            code: warehouse.code,
            name: warehouse.name,
            address: warehouse.address,
            timezone: warehouse.timezone,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return warehouse;
    });

    return {
      warehouse: {
        ...created,
        createdAt: created.createdAt.toISOString(),
      },
      message: "Gudang berhasil dibuat.",
    };
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw conflictError("Kode gudang tersebut sudah terdaftar.");
    }
    throw err;
  }
}

export async function updateWarehouse(
  actor: AuthenticatedActor,
  warehouseId: string,
  input: UpdateWarehouseInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "warehouse:manage" });

  const existing = await db.warehouse.findUnique({
    where: { id: warehouseId },
  });
  if (!existing) {
    throw notFoundError("Gudang tidak ditemukan.");
  }

  const nextName = input.name ?? existing.name;
  const nextAddress =
    input.address !== undefined ? input.address : existing.address;
  const nextTimezone = input.timezone ?? existing.timezone;

  await db.$transaction(async (tx) => {
    await tx.warehouse.update({
      where: { id: warehouseId },
      data: {
        name: nextName,
        address: nextAddress,
        timezone: nextTimezone,
      },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "WAREHOUSE_UPDATED",
        entityType: "Warehouse",
        entityId: warehouseId,
        warehouseId,
        before: {
          name: existing.name,
          address: existing.address,
          timezone: existing.timezone,
        },
        after: {
          name: nextName,
          address: nextAddress,
          timezone: nextTimezone,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );
  });

  return { message: "Data gudang berhasil diperbarui." };
}

export async function setWarehouseActive(
  actor: AuthenticatedActor,
  warehouseId: string,
  input: ToggleActiveInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "warehouse:manage" });

  const existing = await db.warehouse.findUnique({
    where: { id: warehouseId },
  });
  if (!existing) {
    throw notFoundError("Gudang tidak ditemukan.");
  }

  if (existing.isActive === input.isActive) {
    return {
      message: input.isActive
        ? "Gudang sudah aktif."
        : "Gudang sudah nonaktif.",
    };
  }

  if (!input.isActive) {
    const [
      activeLocations,
      activeStock,
      openPo,
      openSo,
      openDelivery,
      openDo,
      openPutaway,
      openPicking,
      openTransfer,
      openStockCount,
      openReturn,
      openAdjustment,
      openShipment,
      openDiscrepancy,
    ] = await Promise.all([
      db.location.count({ where: { warehouseId, isActive: true } }),
      db.inventoryBalance.findFirst({
        where: {
          warehouseId,
          OR: [{ qtyOnHand: { gt: 0 } }, { qtyReserved: { gt: 0 } }],
        },
        select: { id: true },
      }),
      db.purchaseOrder.findFirst({
        where: {
          warehouseId,
          status: { in: ["DRAFT", "APPROVED", "PARTIALLY_RECEIVED"] },
        },
        select: { id: true },
      }),
      db.salesOrder.findFirst({
        where: {
          warehouseId,
          status: { in: ["DRAFT", "APPROVED", "PARTIALLY_FULFILLED"] },
        },
        select: { id: true },
      }),
      db.inboundDelivery.findFirst({
        where: {
          warehouseId,
          status: { in: ["SCHEDULED", "ARRIVED", "RECEIVING"] },
        },
        select: { id: true },
      }),
      db.deliveryOrder.findFirst({
        where: {
          warehouseId,
          status: { in: ["OPEN", "PICKING", "PICKED", "CHECKING", "PACKED"] },
        },
        select: { id: true },
      }),
      db.putawayTask.findFirst({
        where: {
          warehouseId,
          status: { in: ["PENDING", "IN_PROGRESS"] },
        },
        select: { id: true },
      }),
      db.pickingTask.findFirst({
        where: {
          warehouseId,
          status: { in: ["PENDING", "IN_PROGRESS"] },
        },
        select: { id: true },
      }),
      db.internalTransfer.findFirst({
        where: {
          OR: [{ fromWarehouseId: warehouseId }, { toWarehouseId: warehouseId }],
          status: { in: ["DRAFT", "IN_TRANSIT"] },
        },
        select: { id: true },
      }),
      db.stockCount.findFirst({
        where: {
          warehouseId,
          status: { in: ["DRAFT", "IN_PROGRESS", "PENDING_REVIEW"] },
        },
        select: { id: true },
      }),
      db.returnOrder.findFirst({
        where: {
          warehouseId,
          status: { in: ["REGISTERED", "INSPECTED"] },
        },
        select: { id: true },
      }),
      db.inventoryAdjustment.findFirst({
        where: {
          warehouseId,
          status: { in: ["DRAFT", "PENDING_APPROVAL", "APPROVED"] },
        },
        select: { id: true },
      }),
      db.shipment?.findFirst
        ? db.shipment.findFirst({
            where: {
              warehouseId,
              status: { in: ["STAGED", "DISPATCHED"] },
            },
            select: { id: true },
          })
        : Promise.resolve(null),
      db.discrepancy?.findFirst
        ? db.discrepancy.findFirst({
            where: {
              warehouseId,
              status: "OPEN",
            },
            select: { id: true },
          })
        : Promise.resolve(null),
    ]);

    if (activeStock) {
      throw validationError(
        "Gudang tidak dapat dinonaktifkan karena masih memiliki saldo stok aktif.",
      );
    }
    if (
      openPo ||
      openSo ||
      openDelivery ||
      openDo ||
      openPutaway ||
      openPicking ||
      openTransfer ||
      openStockCount ||
      openReturn ||
      openAdjustment ||
      openShipment ||
      openDiscrepancy
    ) {
      throw validationError(
        "Gudang tidak dapat dinonaktifkan karena masih memiliki dokumen atau tugas operasional yang aktif.",
      );
    }
    if (activeLocations > 0) {
      throw validationError(
        "Nonaktifkan seluruh lokasi aktif di gudang ini terlebih dahulu.",
      );
    }
  }

  await db.$transaction(async (tx) => {
    await tx.warehouse.update({
      where: { id: warehouseId },
      data: { isActive: input.isActive },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: input.isActive
          ? "WAREHOUSE_REACTIVATED"
          : "WAREHOUSE_DEACTIVATED",
        entityType: "Warehouse",
        entityId: warehouseId,
        warehouseId,
        before: { isActive: existing.isActive },
        after: { isActive: input.isActive },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );
  });

  return {
    message: input.isActive
      ? "Gudang berhasil diaktifkan kembali."
      : "Gudang berhasil dinonaktifkan.",
  };
}

export async function listLocations(
  actor: AuthenticatedActor,
  warehouseId: string,
  query: Partial<ListLocationsQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertWarehouseReadAccess(actor, warehouseId);

  const warehouse = await db.warehouse.findUnique({
    where: { id: warehouseId },
    select: { id: true, code: true, name: true, isActive: true },
  });
  if (!warehouse) {
    throw notFoundError("Gudang tidak ditemukan.");
  }

  const { page, pageSize } = normalizePagination(query);

  const where = {
    warehouseId,
    ...(query.level ? { level: query.level } : {}),
    ...(query.type ? { type: query.type } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
    ...(query.parentId ? { parentId: query.parentId } : {}),
    ...(query.search
      ? {
          OR: [
            { code: { contains: query.search, mode: "insensitive" as const } },
            { name: { contains: query.search, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.location.findMany({
      where,
      orderBy: [{ level: "asc" }, { code: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        warehouseId: true,
        parentId: true,
        code: true,
        name: true,
        level: true,
        type: true,
        isActive: true,
        createdAt: true,
        parent: {
          select: { id: true, code: true, name: true, level: true },
        },
        _count: {
          select: { children: true },
        },
      },
    }),
    db.location.count({ where }),
  ]);

  return {
    warehouse,
    locations: rows.map((loc) => ({
      id: loc.id,
      warehouseId: loc.warehouseId,
      parentId: loc.parentId,
      code: loc.code,
      name: loc.name,
      level: loc.level,
      type: loc.type,
      isActive: loc.isActive,
      createdAt: loc.createdAt.toISOString(),
      parent: loc.parent,
      childrenCount: loc._count.children,
    })),
    pagination: buildPaginationMeta(page, pageSize, total),
  };
}

export async function getLocationById(
  actor: AuthenticatedActor,
  warehouseId: string,
  locationId: string,
  db: PrismaClient = defaultPrisma,
) {
  assertWarehouseReadAccess(actor, warehouseId);

  const loc = await db.location.findFirst({
    where: { id: locationId, warehouseId },
    select: {
      id: true,
      warehouseId: true,
      parentId: true,
      code: true,
      name: true,
      level: true,
      type: true,
      isActive: true,
      createdAt: true,
      parent: {
        select: { id: true, code: true, name: true, level: true },
      },
      _count: {
        select: { children: true },
      },
    },
  });

  if (!loc) {
    throw notFoundError("Lokasi tidak ditemukan.");
  }

  return {
    id: loc.id,
    warehouseId: loc.warehouseId,
    parentId: loc.parentId,
    code: loc.code,
    name: loc.name,
    level: loc.level,
    type: loc.type,
    isActive: loc.isActive,
    createdAt: loc.createdAt.toISOString(),
    parent: loc.parent,
    childrenCount: loc._count.children,
  };
}

async function validateParentLocation(
  db: PrismaClient,
  warehouseId: string,
  parentId: string,
  childLevel: LocationLevelValue,
  selfId?: string,
) {
  if (selfId && parentId === selfId) {
    throw validationError("Lokasi tidak dapat menjadi induk bagi dirinya sendiri.");
  }

  const parent = await db.location.findFirst({
    where: { id: parentId, warehouseId },
    select: { id: true, level: true, isActive: true, parentId: true },
  });

  if (!parent) {
    throw validationError("Lokasi induk tidak ditemukan di gudang ini.");
  }

  if (!parent.isActive) {
    throw validationError("Lokasi induk tidak aktif.");
  }

  if (LOCATION_LEVEL_RANK[parent.level] >= LOCATION_LEVEL_RANK[childLevel]) {
    throw validationError(
      "Level lokasi induk harus lebih tinggi dari level lokasi ini.",
    );
  }

  // Prevent ancestor cycles when reparenting an existing location
  if (selfId) {
    let cursorParentId = parent.parentId;
    let hops = 0;
    while (cursorParentId && hops < 10) {
      if (cursorParentId === selfId) {
        throw validationError("Hierarki lokasi tidak boleh membentuk siklus.");
      }
      const ancestor = await db.location.findFirst({
        where: { id: cursorParentId, warehouseId },
        select: { parentId: true },
      });
      cursorParentId = ancestor?.parentId ?? null;
      hops += 1;
    }
  }
}

export async function createLocation(
  actor: AuthenticatedActor,
  warehouseId: string,
  input: CreateLocationInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertLocationManageAccess(actor, warehouseId);

  const warehouse = await db.warehouse.findUnique({
    where: { id: warehouseId },
    select: { id: true, isActive: true },
  });
  if (!warehouse) {
    throw notFoundError("Gudang tidak ditemukan.");
  }
  if (!warehouse.isActive) {
    throw validationError(
      "Gudang tidak aktif tidak dapat ditambahkan lokasi baru.",
    );
  }

  if (input.parentId) {
    await validateParentLocation(db, warehouseId, input.parentId, input.level);
  }

  const duplicate = await db.location.findUnique({
    where: { warehouseId_code: { warehouseId, code: input.code } },
    select: { id: true },
  });
  if (duplicate) {
    throw conflictError("Kode lokasi tersebut sudah digunakan di gudang ini.");
  }

  try {
    const created = await db.$transaction(async (tx) => {
      const location = await tx.location.create({
        data: {
          warehouseId,
          parentId: input.parentId ?? null,
          code: input.code,
          name: input.name,
          level: input.level,
          type: input.type,
          isActive: true,
        },
        select: {
          id: true,
          warehouseId: true,
          parentId: true,
          code: true,
          name: true,
          level: true,
          type: true,
          isActive: true,
          createdAt: true,
        },
      });

      await writeAuditLog(
        {
          actorId: actor.userId,
          action: "LOCATION_CREATED",
          entityType: "Location",
          entityId: location.id,
          warehouseId,
          after: {
            code: location.code,
            name: location.name,
            level: location.level,
            type: location.type,
            parentId: location.parentId,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
        tx,
      );

      return location;
    });

    return {
      location: {
        ...created,
        createdAt: created.createdAt.toISOString(),
      },
      message: "Lokasi berhasil dibuat.",
    };
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      throw conflictError("Kode lokasi tersebut sudah digunakan di gudang ini.");
    }
    throw err;
  }
}

export async function updateLocation(
  actor: AuthenticatedActor,
  warehouseId: string,
  locationId: string,
  input: UpdateLocationInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertLocationManageAccess(actor, warehouseId);

  const existing = await db.location.findFirst({
    where: { id: locationId, warehouseId },
    include: {
      children: { select: { id: true, level: true } },
    },
  });
  if (!existing) {
    throw notFoundError("Lokasi tidak ditemukan.");
  }

  const nextName = input.name ?? existing.name;
  const nextLevel = input.level ?? existing.level;
  const nextType = input.type ?? existing.type;
  const nextParentId =
    input.parentId !== undefined ? input.parentId : existing.parentId;

  if (nextParentId) {
    await validateParentLocation(
      db,
      warehouseId,
      nextParentId,
      nextLevel,
      locationId,
    );
  }

  if (
    existing.children.some(
      (child) => LOCATION_LEVEL_RANK[child.level] <= LOCATION_LEVEL_RANK[nextLevel],
    )
  ) {
    throw validationError(
      "Level lokasi harus tetap lebih tinggi dari seluruh lokasi anak.",
    );
  }

  await db.$transaction(async (tx) => {
    await tx.location.update({
      where: { id: locationId },
      data: {
        name: nextName,
        level: nextLevel,
        type: nextType,
        parentId: nextParentId,
      },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "LOCATION_UPDATED",
        entityType: "Location",
        entityId: locationId,
        warehouseId,
        before: {
          name: existing.name,
          level: existing.level,
          type: existing.type,
          parentId: existing.parentId,
        },
        after: {
          name: nextName,
          level: nextLevel,
          type: nextType,
          parentId: nextParentId,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );
  });

  return { message: "Data lokasi berhasil diperbarui." };
}

export async function setLocationActive(
  actor: AuthenticatedActor,
  warehouseId: string,
  locationId: string,
  input: ToggleActiveInput,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
) {
  assertLocationManageAccess(actor, warehouseId);

  const existing = await db.location.findFirst({
    where: { id: locationId, warehouseId },
    include: {
      warehouse: { select: { id: true, isActive: true } },
      parent: { select: { id: true, isActive: true } },
      _count: {
        select: {
          children: { where: { isActive: true } },
        },
      },
    },
  });
  if (!existing) {
    throw notFoundError("Lokasi tidak ditemukan.");
  }

  if (existing.isActive === input.isActive) {
    return {
      message: input.isActive
        ? "Lokasi sudah aktif."
        : "Lokasi sudah nonaktif.",
    };
  }

  if (input.isActive && !existing.warehouse.isActive) {
    throw validationError(
      "Aktifkan gudang terlebih dahulu sebelum mengaktifkan lokasi.",
    );
  }

  if (input.isActive && existing.parent && !existing.parent.isActive) {
    throw validationError("Aktifkan lokasi induk terlebih dahulu.");
  }

  if (!input.isActive && existing._count.children > 0) {
    throw validationError(
      "Nonaktifkan seluruh lokasi anak yang aktif terlebih dahulu.",
    );
  }

  if (!input.isActive) {
    const [
      activeStock,
      openPutaway,
      openPicking,
      openTransferItem,
      openStockCountItem,
      openReceiving,
      openDo,
      openReturn,
      openAdjustmentItem,
    ] = await Promise.all([
      db.inventoryBalance.findFirst({
        where: {
          locationId,
          OR: [{ qtyOnHand: { gt: 0 } }, { qtyReserved: { gt: 0 } }],
        },
        select: { id: true },
      }),
      db.putawayTask.findFirst({
        where: {
          OR: [{ fromLocationId: locationId }, { toLocationId: locationId }],
          status: { in: ["PENDING", "IN_PROGRESS"] },
        },
        select: { id: true },
      }),
      db.pickingTask.findFirst({
        where: {
          OR: [{ fromLocationId: locationId }, { toLocationId: locationId }],
          status: { in: ["PENDING", "IN_PROGRESS"] },
        },
        select: { id: true },
      }),
      db.internalTransferItem.findFirst({
        where: {
          OR: [{ fromLocationId: locationId }, { toLocationId: locationId }],
          transfer: { status: { in: ["DRAFT", "IN_TRANSIT"] } },
        },
        select: { id: true },
      }),
      db.stockCountItem.findFirst({
        where: {
          locationId,
          stockCount: { status: { in: ["DRAFT", "IN_PROGRESS", "PENDING_REVIEW"] } },
        },
        select: { id: true },
      }),
      db.receiving.findFirst({
        where: {
          OR: [
            { receivingLocationId: locationId },
            { quarantineLocationId: locationId },
          ],
          status: "IN_PROGRESS",
        },
        select: { id: true },
      }),
      db.deliveryOrder.findFirst({
        where: {
          stagingLocationId: locationId,
          status: { in: ["OPEN", "PICKING", "PICKED", "CHECKING", "PACKED"] },
        },
        select: { id: true },
      }),
      db.returnOrder.findFirst({
        where: {
          status: { in: ["REGISTERED", "INSPECTED"] },
          OR: [
            { receivingLocationId: locationId },
            { items: { some: { targetLocationId: locationId } } },
          ],
        },
        select: { id: true },
      }),
      db.inventoryAdjustmentItem.findFirst({
        where: {
          locationId,
          adjustment: {
            status: { in: ["DRAFT", "PENDING_APPROVAL", "APPROVED"] },
          },
        },
        select: { id: true },
      }),
    ]);

    if (activeStock) {
      throw validationError(
        "Lokasi tidak dapat dinonaktifkan karena masih memiliki saldo stok aktif.",
      );
    }
    if (
      openPutaway ||
      openPicking ||
      openTransferItem ||
      openStockCountItem ||
      openReceiving ||
      openDo ||
      openReturn ||
      openAdjustmentItem
    ) {
      throw validationError(
        "Lokasi tidak dapat dinonaktifkan karena masih digunakan oleh tugas atau dokumen operasional yang aktif.",
      );
    }
  }

  await db.$transaction(async (tx) => {
    await tx.location.update({
      where: { id: locationId },
      data: { isActive: input.isActive },
    });

    await writeAuditLog(
      {
        actorId: actor.userId,
        action: input.isActive
          ? "LOCATION_REACTIVATED"
          : "LOCATION_DEACTIVATED",
        entityType: "Location",
        entityId: locationId,
        warehouseId,
        before: { isActive: existing.isActive },
        after: { isActive: input.isActive },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );
  });

  return {
    message: input.isActive
      ? "Lokasi berhasil diaktifkan kembali."
      : "Lokasi berhasil dinonaktifkan.",
  };
}

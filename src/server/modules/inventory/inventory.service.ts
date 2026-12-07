import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import {
  forbiddenError,
  notFoundError,
  validationError,
} from "@/lib/errors";
import { prisma as defaultPrisma } from "@/server/db/prisma";
import {
  assertAuthorized,
  hasWarehouseAccess,
  type AuthenticatedActor,
} from "@/server/security/rbac";
import {
  postMovementInputSchema,
  reserveStockInputSchema,
  transferInventoryInputSchema,
  type ListBalancesQuery,
  type ListMovementsQuery,
  type PostMovementInput,
  type ReserveStockInput,
  type StockStatusValue,
  type TransferInventoryInput,
} from "./inventory.schema";

export type InventoryDbClient = PrismaClient | Prisma.TransactionClient;

const SCALE_FACTOR = 1_000_000;

export function roundQty(value: number): number {
  return Math.round(value * SCALE_FACTOR) / SCALE_FACTOR;
}

export function decimalToNumber(
  value: Prisma.Decimal | number | string | null | undefined,
): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") return roundQty(value);
  return roundQty(Number(value));
}

export function computeAvailableQty(
  status: StockStatusValue,
  qtyOnHand: number,
  qtyReserved: number,
): number {
  if (status !== "AVAILABLE") return 0;
  return roundQty(Math.max(0, qtyOnHand - qtyReserved));
}

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: string }).code === "P2002"
  );
}

async function assertLocationBelongsToWarehouse(
  tx: Prisma.TransactionClient,
  locationId: string,
  warehouseId: string,
): Promise<void> {
  const location = await tx.location.findUnique({
    where: { id: locationId },
    select: { id: true, warehouseId: true },
  });

  if (!location || location.warehouseId !== warehouseId) {
    throw validationError(
      "Lokasi tidak ditemukan atau tidak termasuk dalam gudang yang dipilih.",
    );
  }
}

async function runInTransaction<T>(
  db: InventoryDbClient,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  if ("$transaction" in db && typeof db.$transaction === "function") {
    return db.$transaction((tx) => fn(tx));
  }
  return fn(db as Prisma.TransactionClient);
}

interface LockedBalanceRow {
  id: string;
  qtyOnHand: number;
  qtyReserved: number;
}

async function ensureAndLockBalance(
  tx: Prisma.TransactionClient,
  key: {
    warehouseId: string;
    locationId: string;
    productId: string;
    status: StockStatusValue;
  },
): Promise<LockedBalanceRow> {
  if (
    "$executeRaw" in tx &&
    typeof tx.$executeRaw === "function" &&
    "$queryRaw" in tx &&
    typeof tx.$queryRaw === "function"
  ) {
    // Use INSERT ... ON CONFLICT DO NOTHING so concurrent initializers never
    // trigger a unique-violation error that would abort the PostgreSQL transaction.
    const id = `bal_${randomUUID().replace(/-/g, "").slice(0, 20)}`;
    await tx.$executeRaw`
      INSERT INTO "inventory_balances" ("id", "warehouse_id", "location_id", "product_id", "status", "qty_on_hand", "qty_reserved", "updated_at")
      VALUES (${id}, ${key.warehouseId}, ${key.locationId}, ${key.productId}, CAST(${key.status} AS "StockStatus"), 0, 0, NOW())
      ON CONFLICT ("warehouse_id", "location_id", "product_id", "status")
      DO NOTHING
    `;

    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        qty_on_hand: Prisma.Decimal | string | number;
        qty_reserved: Prisma.Decimal | string | number;
      }>
    >`
      SELECT "id", "qty_on_hand", "qty_reserved"
      FROM "inventory_balances"
      WHERE "warehouse_id" = ${key.warehouseId}
        AND "location_id" = ${key.locationId}
        AND "product_id" = ${key.productId}
        AND "status" = CAST(${key.status} AS "StockStatus")
      FOR UPDATE
    `;

    const row = rows[0];
    if (!row) {
      throw new Error("Failed to lock inventory balance row.");
    }
    return {
      id: row.id,
      qtyOnHand: decimalToNumber(row.qty_on_hand),
      qtyReserved: decimalToNumber(row.qty_reserved),
    };
  }

  try {
    await tx.inventoryBalance.upsert({
      where: {
        warehouseId_locationId_productId_status: key,
      },
      create: {
        ...key,
        qtyOnHand: 0,
        qtyReserved: 0,
      },
      update: {},
      select: { id: true },
    });
  } catch (err) {
    if (!isUniqueConstraintError(err)) {
      throw err;
    }
  }

  const row = await tx.inventoryBalance.findUnique({
    where: {
      warehouseId_locationId_productId_status: key,
    },
    select: {
      id: true,
      qtyOnHand: true,
      qtyReserved: true,
    },
  });

  if (!row) {
    throw new Error("Failed to locate inventory balance row.");
  }

  return {
    id: row.id,
    qtyOnHand: decimalToNumber(row.qtyOnHand),
    qtyReserved: decimalToNumber(row.qtyReserved),
  };
}

/**
 * Atomically appends an InventoryMovement to the ledger and updates
 * the corresponding InventoryBalance projection under a row-level lock.
 * Idempotent by `idempotencyKey` and strictly prevents negative stock.
 */
export async function postInventoryMovement(
  rawInput: PostMovementInput,
  db: InventoryDbClient = defaultPrisma,
) {
  const input = postMovementInputSchema.parse(rawInput);
  const qtyDelta = roundQty(input.qtyDelta);

  return runInTransaction(db, async (tx) => {
    const existing = await tx.inventoryMovement.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });

    if (existing) {
      const balance = await tx.inventoryBalance.findUnique({
        where: {
          warehouseId_locationId_productId_status: {
            warehouseId: existing.warehouseId,
            locationId: existing.locationId,
            productId: existing.productId,
            status: existing.status,
          },
        },
      });
      return {
        movement: existing,
        balance,
        duplicated: true as const,
      };
    }

    await assertLocationBelongsToWarehouse(tx, input.locationId, input.warehouseId);

    const locked = await ensureAndLockBalance(tx, {
      warehouseId: input.warehouseId,
      locationId: input.locationId,
      productId: input.productId,
      status: input.status,
    });

    const nextOnHand = roundQty(locked.qtyOnHand + qtyDelta);
    if (nextOnHand < 0) {
      throw validationError(
        "Stok tidak mencukupi untuk pergerakan ini (saldo tidak boleh negatif).",
      );
    }
    if (nextOnHand < locked.qtyReserved) {
      throw validationError(
        "Stok tersedia tidak mencukupi karena sebagian sedang dicadangkan (reserved).",
      );
    }

    const balance = await tx.inventoryBalance.update({
      where: { id: locked.id },
      data: { qtyOnHand: nextOnHand },
    });

    const movement = await tx.inventoryMovement.create({
      data: {
        warehouseId: input.warehouseId,
        locationId: input.locationId,
        productId: input.productId,
        movementType: input.movementType,
        status: input.status,
        qtyDelta,
        balanceAfter: nextOnHand,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        referenceCode: input.referenceCode ?? null,
        idempotencyKey: input.idempotencyKey,
        reason: input.reason ?? null,
        actorId: input.actorId ?? null,
      },
    });

    return {
      movement,
      balance,
      duplicated: false as const,
    };
  });
}

/**
 * Atomically moves stock between two locations and/or statuses within the same
 * warehouse by posting a paired debit and credit movement in one transaction.
 */
export async function transferInventory(
  rawInput: TransferInventoryInput,
  db: InventoryDbClient = defaultPrisma,
) {
  const input = transferInventoryInputSchema.parse(rawInput);

  if (
    input.fromLocationId === input.toLocationId &&
    input.fromStatus === input.toStatus
  ) {
    throw validationError(
      "Lokasi dan status tujuan tidak boleh sama dengan asal.",
    );
  }

  return runInTransaction(db, async (tx) => {
    // Lock both balance rows in canonical deterministic order to prevent deadlocks
    // under concurrent opposite-direction transfers (e.g. A->B and B->A).
    const keys: Array<{
      warehouseId: string;
      locationId: string;
      productId: string;
      status: StockStatusValue;
    }> = [
      {
        warehouseId: input.warehouseId,
        locationId: input.fromLocationId,
        productId: input.productId,
        status: input.fromStatus,
      },
      {
        warehouseId: input.warehouseId,
        locationId: input.toLocationId,
        productId: input.productId,
        status: input.toStatus,
      },
    ];
    keys.sort((a, b) =>
      `${a.locationId}:${a.status}`.localeCompare(`${b.locationId}:${b.status}`),
    );
    for (const k of keys) {
      await assertLocationBelongsToWarehouse(tx, k.locationId, k.warehouseId);
      await ensureAndLockBalance(tx, k);
    }

    const outResult = await postInventoryMovement(
      {
        warehouseId: input.warehouseId,
        locationId: input.fromLocationId,
        productId: input.productId,
        movementType: input.movementType,
        status: input.fromStatus,
        qtyDelta: -input.qty,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        referenceCode: input.referenceCode,
        idempotencyKey: `${input.idempotencyKey}:out`,
        reason: input.reason,
        actorId: input.actorId,
      },
      tx,
    );

    const inResult = await postInventoryMovement(
      {
        warehouseId: input.warehouseId,
        locationId: input.toLocationId,
        productId: input.productId,
        movementType: input.movementType,
        status: input.toStatus,
        qtyDelta: input.qty,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        referenceCode: input.referenceCode,
        idempotencyKey: `${input.idempotencyKey}:in`,
        reason: input.reason,
        actorId: input.actorId,
      },
      tx,
    );

    return {
      outMovement: outResult.movement,
      inMovement: inResult.movement,
      fromBalance: outResult.balance,
      toBalance: inResult.balance,
      duplicated: outResult.duplicated && inResult.duplicated,
    };
  });
}

/**
 * Reserves AVAILABLE stock at a specific location without altering qtyOnHand.
 * Idempotent by `idempotencyKey` and protected by a row-level lock.
 */
export async function reserveInventory(
  rawInput: ReserveStockInput,
  db: InventoryDbClient = defaultPrisma,
) {
  const input = reserveStockInputSchema.parse(rawInput);
  const qty = roundQty(input.qty);

  return runInTransaction(db, async (tx) => {
    const existing = await tx.inventoryReservation.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });

    if (existing) {
      return { reservation: existing, duplicated: true as const };
    }

    await assertLocationBelongsToWarehouse(tx, input.locationId, input.warehouseId);

    const locked = await ensureAndLockBalance(tx, {
      warehouseId: input.warehouseId,
      locationId: input.locationId,
      productId: input.productId,
      status: "AVAILABLE",
    });

    const available = roundQty(locked.qtyOnHand - locked.qtyReserved);
    if (available < qty) {
      throw validationError(
        "Stok tersedia (available) tidak mencukupi untuk reservasi.",
      );
    }

    const nextReserved = roundQty(locked.qtyReserved + qty);
    await tx.inventoryBalance.update({
      where: { id: locked.id },
      data: { qtyReserved: nextReserved },
    });

    const reservation = await tx.inventoryReservation.create({
      data: {
        warehouseId: input.warehouseId,
        locationId: input.locationId,
        productId: input.productId,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        qty,
        status: "ACTIVE",
        idempotencyKey: input.idempotencyKey,
        createdById: input.actorId ?? null,
      },
    });

    return { reservation, duplicated: false as const };
  });
}

/**
 * Releases, fulfills, or cancels an ACTIVE reservation and decrements
 * InventoryBalance.qtyReserved atomically.
 */
export async function releaseReservation(
  reservationId: string,
  targetStatus: "RELEASED" | "FULFILLED" | "CANCELLED",
  db: InventoryDbClient = defaultPrisma,
) {
  return runInTransaction(db, async (tx) => {
    // Acquire row-level lock on the reservation first so concurrent release
    // calls cannot both observe ACTIVE and double-decrement qtyReserved.
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "inventory_reservations"
        WHERE "id" = ${reservationId}
        FOR UPDATE
      `;
    }

    const reservation = await tx.inventoryReservation.findUnique({
      where: { id: reservationId },
    });

    if (!reservation) {
      throw notFoundError("Reservasi inventaris tidak ditemukan.");
    }

    if (reservation.status === targetStatus) {
      return { reservation, duplicated: true as const };
    }

    if (reservation.status !== "ACTIVE") {
      throw validationError(
        "Reservasi ini sudah tidak aktif dan tidak dapat diubah statusnya.",
      );
    }

    const locked = await ensureAndLockBalance(tx, {
      warehouseId: reservation.warehouseId,
      locationId: reservation.locationId,
      productId: reservation.productId,
      status: "AVAILABLE",
    });

    const reserveQty = decimalToNumber(reservation.qty);
    const nextReserved = roundQty(Math.max(0, locked.qtyReserved - reserveQty));

    await tx.inventoryBalance.update({
      where: { id: locked.id },
      data: { qtyReserved: nextReserved },
    });

    const updated = await tx.inventoryReservation.update({
      where: { id: reservation.id },
      data: {
        status: targetStatus,
        releasedAt: new Date(),
      },
    });

    return { reservation: updated, duplicated: false as const };
  });
}

/**
 * Partially or fully consumes an ACTIVE reservation during picking, decrementing
 * InventoryBalance.qtyReserved by `consumeQty` and marking the reservation FULFILLED
 * once fully consumed.
 */
export async function consumeReservation(
  reservationId: string,
  rawConsumeQty: number,
  db: InventoryDbClient = defaultPrisma,
) {
  const consumeQty = roundQty(rawConsumeQty);
  if (consumeQty <= 0) {
    throw validationError("Jumlah konsumsi reservasi harus lebih dari 0.");
  }

  return runInTransaction(db, async (tx) => {
    if ("$queryRaw" in tx && typeof tx.$queryRaw === "function") {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "inventory_reservations"
        WHERE "id" = ${reservationId}
        FOR UPDATE
      `;
    }

    const reservation = await tx.inventoryReservation.findUnique({
      where: { id: reservationId },
    });

    if (!reservation) {
      throw notFoundError("Reservasi inventaris tidak ditemukan.");
    }
    if (reservation.status !== "ACTIVE") {
      throw validationError(
        "Reservasi ini sudah tidak aktif dan tidak dapat digunakan untuk picking.",
      );
    }

    const currentQty = decimalToNumber(reservation.qty);
    if (consumeQty > currentQty) {
      throw validationError(
        "Jumlah picking melebihi sisa reservasi pada lokasi ini.",
      );
    }

    const locked = await ensureAndLockBalance(tx, {
      warehouseId: reservation.warehouseId,
      locationId: reservation.locationId,
      productId: reservation.productId,
      status: "AVAILABLE",
    });

    const nextReserved = roundQty(Math.max(0, locked.qtyReserved - consumeQty));
    await tx.inventoryBalance.update({
      where: { id: locked.id },
      data: { qtyReserved: nextReserved },
    });

    const remainingReservationQty = roundQty(currentQty - consumeQty);
    const updated = await tx.inventoryReservation.update({
      where: { id: reservation.id },
      data:
        remainingReservationQty <= 0
          ? { status: "FULFILLED", releasedAt: new Date() }
          : { qty: remainingReservationQty },
    });

    return { reservation: updated, consumedQty: consumeQty };
  });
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

export async function listInventoryBalances(
  actor: AuthenticatedActor,
  query: Partial<ListBalancesQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "inventory:read" });

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));

  if (allowedWarehouseIds.length === 0) {
    return {
      balances: [],
      summary: {
        totalOnHand: 0,
        totalReserved: 0,
        totalAvailable: 0,
        totalQuarantine: 0,
        totalDamaged: 0,
      },
      pagination: { page, pageSize, total: 0, totalPages: 1 },
    };
  }

  const where: Prisma.InventoryBalanceWhereInput = {
    warehouseId: { in: allowedWarehouseIds },
    ...(query.locationId ? { locationId: query.locationId } : {}),
    ...(query.productId ? { productId: query.productId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(!query.includeZero ? { qtyOnHand: { gt: 0 } } : {}),
    ...(query.search
      ? {
          OR: [
            {
              product: {
                sku: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              product: {
                name: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              location: {
                code: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              location: {
                name: { contains: query.search, mode: "insensitive" },
              },
            },
          ],
        }
      : {}),
  };

  const [rows, total, grouped] = await Promise.all([
    db.inventoryBalance.findMany({
      where,
      orderBy: [
        { warehouse: { code: "asc" } },
        { product: { sku: "asc" } },
        { location: { code: "asc" } },
      ],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        location: {
          select: { id: true, code: true, name: true, level: true, type: true },
        },
        product: {
          select: {
            id: true,
            sku: true,
            name: true,
            baseUom: true,
            minStock: true,
          },
        },
      },
    }),
    db.inventoryBalance.count({ where }),
    db.inventoryBalance.groupBy({
      by: ["status"],
      where: {
        warehouseId: { in: allowedWarehouseIds },
        qtyOnHand: { gt: 0 },
      },
      _sum: {
        qtyOnHand: true,
        qtyReserved: true,
      },
    }),
  ]);

  let totalOnHand = 0;
  let totalReserved = 0;
  let totalAvailable = 0;
  let totalQuarantine = 0;
  let totalDamaged = 0;

  for (const bucket of grouped) {
    const onHand = decimalToNumber(bucket._sum.qtyOnHand);
    const reserved = decimalToNumber(bucket._sum.qtyReserved);
    totalOnHand = roundQty(totalOnHand + onHand);
    totalReserved = roundQty(totalReserved + reserved);
    if (bucket.status === "AVAILABLE") {
      totalAvailable = roundQty(totalAvailable + Math.max(0, onHand - reserved));
    } else if (bucket.status === "QUARANTINE") {
      totalQuarantine = roundQty(totalQuarantine + onHand);
    } else if (bucket.status === "DAMAGED") {
      totalDamaged = roundQty(totalDamaged + onHand);
    }
  }

  return {
    balances: rows.map((row) => {
      const qtyOnHand = decimalToNumber(row.qtyOnHand);
      const qtyReserved = decimalToNumber(row.qtyReserved);
      return {
        id: row.id,
        warehouse: row.warehouse,
        location: row.location,
        product: row.product,
        status: row.status,
        qtyOnHand,
        qtyReserved,
        qtyAvailable: computeAvailableQty(row.status, qtyOnHand, qtyReserved),
        updatedAt: row.updatedAt,
      };
    }),
    summary: {
      totalOnHand,
      totalReserved,
      totalAvailable,
      totalQuarantine,
      totalDamaged,
    },
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    },
  };
}

export async function listInventoryMovements(
  actor: AuthenticatedActor,
  query: Partial<ListMovementsQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "inventory:read" });

  const allowedWarehouseIds = resolveAllowedWarehouseIds(
    actor,
    query.warehouseId,
  );
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));

  if (allowedWarehouseIds.length === 0) {
    return {
      movements: [],
      pagination: { page, pageSize, total: 0, totalPages: 1 },
    };
  }

  const where: Prisma.InventoryMovementWhereInput = {
    warehouseId: { in: allowedWarehouseIds },
    ...(query.locationId ? { locationId: query.locationId } : {}),
    ...(query.productId ? { productId: query.productId } : {}),
    ...(query.movementType ? { movementType: query.movementType } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.referenceType ? { referenceType: query.referenceType } : {}),
    ...(query.search
      ? {
          OR: [
            {
              referenceCode: { contains: query.search, mode: "insensitive" },
            },
            {
              referenceId: { contains: query.search, mode: "insensitive" },
            },
            {
              product: {
                sku: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              product: {
                name: { contains: query.search, mode: "insensitive" },
              },
            },
            {
              location: {
                code: { contains: query.search, mode: "insensitive" },
              },
            },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.inventoryMovement.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        location: { select: { id: true, code: true, name: true, type: true } },
        product: {
          select: { id: true, sku: true, name: true, baseUom: true },
        },
        actor: {
          select: { id: true, employeeCode: true, fullName: true },
        },
      },
    }),
    db.inventoryMovement.count({ where }),
  ]);

  return {
    movements: rows.map((row) => ({
      id: row.id,
      warehouse: row.warehouse,
      location: row.location,
      product: row.product,
      movementType: row.movementType,
      status: row.status,
      qtyDelta: decimalToNumber(row.qtyDelta),
      balanceAfter: decimalToNumber(row.balanceAfter),
      referenceType: row.referenceType,
      referenceId: row.referenceId,
      referenceCode: row.referenceCode,
      reason: row.reason,
      actor: row.actor,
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

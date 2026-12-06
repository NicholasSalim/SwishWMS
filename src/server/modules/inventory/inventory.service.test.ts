import { describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { AppError } from "@/lib/errors";
import type { AuthenticatedActor } from "@/server/security/rbac";
import {
  computeAvailableQty,
  listInventoryBalances,
  listInventoryMovements,
  postInventoryMovement,
  releaseReservation,
  reserveInventory,
  transferInventory,
} from "./inventory.service";
import type { StockStatusValue } from "./inventory.schema";

function makeActor(
  overrides: Partial<AuthenticatedActor> = {},
): AuthenticatedActor {
  return {
    userId: "user-1",
    employeeCode: "EMP-0001",
    email: "ops@example.com",
    fullName: "Ops User",
    mustChangePassword: false,
    roles: ["WAREHOUSE_OPERATOR"],
    permissions: new Set(["inventory:read"]),
    warehouseIds: new Set(["wh-1"]),
    ...overrides,
  };
}

interface StoredBalance {
  id: string;
  warehouseId: string;
  locationId: string;
  productId: string;
  status: StockStatusValue;
  qtyOnHand: number;
  qtyReserved: number;
  updatedAt: Date;
}

interface StoredMovement {
  id: string;
  warehouseId: string;
  locationId: string;
  productId: string;
  movementType: string;
  status: StockStatusValue;
  qtyDelta: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string;
  referenceCode: string | null;
  idempotencyKey: string;
  reason: string | null;
  actorId: string | null;
  createdAt: Date;
}

interface StoredReservation {
  id: string;
  warehouseId: string;
  locationId: string;
  productId: string;
  referenceType: string;
  referenceId: string;
  qty: number;
  status: "ACTIVE" | "RELEASED" | "FULFILLED" | "CANCELLED";
  idempotencyKey: string;
  createdById: string | null;
  releasedAt: Date | null;
  createdAt: Date;
}

function createInMemoryInventoryDb() {
  const locations = new Map<string, { id: string; warehouseId: string }>([
    ["loc-rcv", { id: "loc-rcv", warehouseId: "wh-1" }],
    ["loc-bin", { id: "loc-bin", warehouseId: "wh-1" }],
    ["loc-other-wh", { id: "loc-other-wh", warehouseId: "wh-2" }],
  ]);

  const balances = new Map<string, StoredBalance>();
  const movements = new Map<string, StoredMovement>();
  const reservations = new Map<string, StoredReservation>();
  let idSeq = 0;

  function balKey(k: {
    warehouseId: string;
    locationId: string;
    productId: string;
    status: StockStatusValue;
  }) {
    return `${k.warehouseId}|${k.locationId}|${k.productId}|${k.status}`;
  }

  const db = {
    location: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        locations.get(where.id) ?? null,
    },
    inventoryBalance: {
      upsert: async ({
        where,
        create,
      }: {
        where: {
          warehouseId_locationId_productId_status: {
            warehouseId: string;
            locationId: string;
            productId: string;
            status: StockStatusValue;
          };
        };
        create: {
          warehouseId: string;
          locationId: string;
          productId: string;
          status: StockStatusValue;
          qtyOnHand: number;
          qtyReserved: number;
        };
      }) => {
        const key = balKey(where.warehouseId_locationId_productId_status);
        let row = balances.get(key);
        if (!row) {
          row = {
            id: `bal-${++idSeq}`,
            ...create,
            updatedAt: new Date(),
          };
          balances.set(key, row);
        }
        return row;
      },
      findUnique: async ({
        where,
      }: {
        where: {
          warehouseId_locationId_productId_status: {
            warehouseId: string;
            locationId: string;
            productId: string;
            status: StockStatusValue;
          };
        };
      }) => balances.get(balKey(where.warehouseId_locationId_productId_status)) ?? null,
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { qtyOnHand?: number; qtyReserved?: number };
      }) => {
        for (const row of balances.values()) {
          if (row.id === where.id) {
            if (data.qtyOnHand !== undefined) row.qtyOnHand = data.qtyOnHand;
            if (data.qtyReserved !== undefined) row.qtyReserved = data.qtyReserved;
            row.updatedAt = new Date();
            return row;
          }
        }
        throw new Error("Balance not found");
      },
      findMany: async () => [],
      count: async () => 0,
      groupBy: async () => [],
    },
    inventoryMovement: {
      findUnique: async ({
        where,
      }: {
        where: { idempotencyKey: string };
      }) => movements.get(where.idempotencyKey) ?? null,
      create: async ({ data }: { data: Omit<StoredMovement, "id" | "createdAt"> }) => {
        const record: StoredMovement = {
          id: `mov-${++idSeq}`,
          ...data,
          createdAt: new Date(),
        };
        movements.set(data.idempotencyKey, record);
        return record;
      },
      findMany: async () => [],
      count: async () => 0,
    },
    inventoryReservation: {
      findUnique: async ({
        where,
      }: {
        where: { id?: string; idempotencyKey?: string };
      }) => {
        if (where.idempotencyKey) {
          for (const r of reservations.values()) {
            if (r.idempotencyKey === where.idempotencyKey) return r;
          }
          return null;
        }
        if (where.id) return reservations.get(where.id) ?? null;
        return null;
      },
      create: async ({
        data,
      }: {
        data: Omit<StoredReservation, "id" | "releasedAt" | "createdAt">;
      }) => {
        const record: StoredReservation = {
          id: `res-${++idSeq}`,
          ...data,
          releasedAt: null,
          createdAt: new Date(),
        };
        reservations.set(record.id, record);
        return record;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<StoredReservation>;
      }) => {
        const row = reservations.get(where.id);
        if (!row) throw new Error("Reservation not found");
        Object.assign(row, data);
        return row;
      },
    },
  };

  return {
    db: db as unknown as PrismaClient,
    balances,
    movements,
    reservations,
  };
}

describe("inventory.service", () => {
  it("computes available quantity only for AVAILABLE status", () => {
    expect(computeAvailableQty("AVAILABLE", 100, 30)).toBe(70);
    expect(computeAvailableQty("QUARANTINE", 100, 0)).toBe(0);
    expect(computeAvailableQty("DAMAGED", 50, 0)).toBe(0);
    expect(computeAvailableQty("STAGED", 20, 0)).toBe(0);
  });

  it("posts inbound movement, updates balance, and is idempotent on duplicate key", async () => {
    const { db, movements } = createInMemoryInventoryDb();

    const first = await postInventoryMovement(
      {
        warehouseId: "wh-1",
        locationId: "loc-rcv",
        productId: "prod-1",
        movementType: "INBOUND_RECEIPT",
        status: "AVAILABLE",
        qtyDelta: 100,
        referenceType: "GRN",
        referenceId: "grn-1",
        referenceCode: "GRN-WH01-202612-0001",
        idempotencyKey: "grn-1:line-1",
        actorId: "user-1",
      },
      db,
    );

    expect(first.duplicated).toBe(false);
    expect(first.movement.balanceAfter).toBe(100);
    expect(first.balance?.qtyOnHand).toBe(100);

    // Retry with identical idempotencyKey must not double-post
    const retry = await postInventoryMovement(
      {
        warehouseId: "wh-1",
        locationId: "loc-rcv",
        productId: "prod-1",
        movementType: "INBOUND_RECEIPT",
        status: "AVAILABLE",
        qtyDelta: 100,
        referenceType: "GRN",
        referenceId: "grn-1",
        referenceCode: "GRN-WH01-202612-0001",
        idempotencyKey: "grn-1:line-1",
        actorId: "user-1",
      },
      db,
    );

    expect(retry.duplicated).toBe(true);
    expect(retry.balance?.qtyOnHand).toBe(100);
    expect(movements.size).toBe(1);
  });

  it("prevents negative inventory balances", async () => {
    const { db } = createInMemoryInventoryDb();

    await expect(
      postInventoryMovement(
        {
          warehouseId: "wh-1",
          locationId: "loc-rcv",
          productId: "prod-1",
          movementType: "OUTBOUND_DISPATCH",
          status: "AVAILABLE",
          qtyDelta: -10,
          referenceType: "DISPATCH",
          referenceId: "disp-1",
          idempotencyKey: "disp-1:line-1",
        },
        db,
      ),
    ).rejects.toThrow(AppError);
  });

  it("rejects movements referencing a location outside the specified warehouse", async () => {
    const { db } = createInMemoryInventoryDb();

    await expect(
      postInventoryMovement(
        {
          warehouseId: "wh-1",
          locationId: "loc-other-wh",
          productId: "prod-1",
          movementType: "INBOUND_RECEIPT",
          status: "AVAILABLE",
          qtyDelta: 25,
          referenceType: "GRN",
          referenceId: "grn-bad",
          idempotencyKey: "grn-bad:line-1",
        },
        db,
      ),
    ).rejects.toThrow(AppError);
  });

  it("transfers stock atomically between locations and preserves total stock", async () => {
    const { db } = createInMemoryInventoryDb();

    await postInventoryMovement(
      {
        warehouseId: "wh-1",
        locationId: "loc-rcv",
        productId: "prod-1",
        movementType: "INBOUND_RECEIPT",
        status: "AVAILABLE",
        qtyDelta: 60,
        referenceType: "GRN",
        referenceId: "grn-2",
        idempotencyKey: "grn-2:line-1",
      },
      db,
    );

    const xfer = await transferInventory(
      {
        warehouseId: "wh-1",
        fromLocationId: "loc-rcv",
        toLocationId: "loc-bin",
        productId: "prod-1",
        fromStatus: "AVAILABLE",
        toStatus: "AVAILABLE",
        qty: 40,
        movementType: "PUTAWAY",
        referenceType: "PUTAWAY_TASK",
        referenceId: "put-1",
        idempotencyKey: "put-1:confirm",
      },
      db,
    );

    expect(xfer.duplicated).toBe(false);
    expect(xfer.fromBalance?.qtyOnHand).toBe(20);
    expect(xfer.toBalance?.qtyOnHand).toBe(40);
  });

  it("reserves available stock, blocks over-reservation and deducting reserved stock, and releases cleanly", async () => {
    const { db } = createInMemoryInventoryDb();

    await postInventoryMovement(
      {
        warehouseId: "wh-1",
        locationId: "loc-bin",
        productId: "prod-1",
        movementType: "INBOUND_RECEIPT",
        status: "AVAILABLE",
        qtyDelta: 50,
        referenceType: "GRN",
        referenceId: "grn-3",
        idempotencyKey: "grn-3:line-1",
      },
      db,
    );

    const res = await reserveInventory(
      {
        warehouseId: "wh-1",
        locationId: "loc-bin",
        productId: "prod-1",
        referenceType: "SALES_ORDER",
        referenceId: "so-1",
        qty: 30,
        idempotencyKey: "so-1:res-1",
      },
      db,
    );
    expect(res.duplicated).toBe(false);
    expect(res.reservation.status).toBe("ACTIVE");

    // Over-reservation (only 20 available left) must fail
    await expect(
      reserveInventory(
        {
          warehouseId: "wh-1",
          locationId: "loc-bin",
          productId: "prod-1",
          referenceType: "SALES_ORDER",
          referenceId: "so-2",
          qty: 25,
          idempotencyKey: "so-2:res-1",
        },
        db,
      ),
    ).rejects.toThrow(AppError);

    // Deducting 25 (would leave 25 < 30 reserved) must fail
    await expect(
      postInventoryMovement(
        {
          warehouseId: "wh-1",
          locationId: "loc-bin",
          productId: "prod-1",
          movementType: "ADJUSTMENT_OUT",
          status: "AVAILABLE",
          qtyDelta: -25,
          referenceType: "ADJUSTMENT",
          referenceId: "adj-1",
          idempotencyKey: "adj-1:line-1",
        },
        db,
      ),
    ).rejects.toThrow(AppError);

    // Release reservation -> frees up the 30 units
    const released = await releaseReservation(res.reservation.id, "RELEASED", db);
    expect(released.duplicated).toBe(false);
    expect(released.reservation.status).toBe("RELEASED");

    // Releasing again with same target status is idempotent
    const releasedAgain = await releaseReservation(
      res.reservation.id,
      "RELEASED",
      db,
    );
    expect(releasedAgain.duplicated).toBe(true);
  });

  it("enforces inventory:read permission and warehouse scope on queries", async () => {
    const { db } = createInMemoryInventoryDb();

    const noPermActor = makeActor({ permissions: new Set(["dashboard:read"]) });
    await expect(listInventoryBalances(noPermActor, {}, db)).rejects.toThrow(
      AppError,
    );
    await expect(listInventoryMovements(noPermActor, {}, db)).rejects.toThrow(
      AppError,
    );

    const wh1Actor = makeActor({ warehouseIds: new Set(["wh-1"]) });
    await expect(
      listInventoryBalances(wh1Actor, { warehouseId: "wh-2" }, db),
    ).rejects.toThrow(AppError);
    await expect(
      listInventoryMovements(wh1Actor, { warehouseId: "wh-2" }, db),
    ).rejects.toThrow(AppError);
  });
});

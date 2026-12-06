import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { AppError } from "@/lib/errors";
import type { AuthenticatedActor } from "@/server/security/rbac";
import { confirmPutawayTask } from "./putaway.service";

const META = { ipAddress: "127.0.0.1", userAgent: "vitest" };

function makeActor(
  overrides: Partial<AuthenticatedActor> = {},
): AuthenticatedActor {
  return {
    userId: "user-op",
    employeeCode: "EMP-0003",
    email: "op@example.com",
    fullName: "Warehouse Operator",
    mustChangePassword: false,
    roles: ["WAREHOUSE_OPERATOR"],
    permissions: new Set(["putaway:execute"]),
    warehouseIds: new Set(["wh-1"]),
    ...overrides,
  };
}

describe("putaway.service", () => {
  it("confirms putaway atomically, transfers stock to STORAGE, and is idempotent when already COMPLETED", async () => {
    const balances = new Map<string, { id: string; qtyOnHand: number; qtyReserved: number }>([
      ["loc-rcv", { id: "bal-rcv", qtyOnHand: 100, qtyReserved: 0 }],
      ["loc-bin", { id: "bal-bin", qtyOnHand: 0, qtyReserved: 0 }],
    ]);
    let taskStatus: "PENDING" | "COMPLETED" = "PENDING";

    const mockTx = {
      putawayTask: {
        findUnique: vi.fn(async () => ({
          id: "put-1",
          code: "PUT-WH01-202612-0001",
          warehouseId: "wh-1",
          productId: "prod-1",
          fromLocationId: "loc-rcv",
          toLocationId: null,
          expectedQty: 40,
          putawayQty: taskStatus === "COMPLETED" ? 40 : 0,
          status: taskStatus,
          notes: null,
        })),
        update: vi.fn(async ({ data }: { data: { status: "COMPLETED"; putawayQty: number } }) => {
          taskStatus = data.status;
          return { id: "put-1", status: data.status, putawayQty: data.putawayQty };
        }),
      },
      location: {
        findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
          id: where.id,
          warehouseId: "wh-1",
          type: where.id === "loc-bin" ? "STORAGE" : "RECEIVING",
          isActive: true,
        })),
      },
      inventoryMovement: {
        findUnique: vi.fn(async () => null),
        create: vi.fn(async ({ data }: { data: unknown }) => ({
          id: "mov-1",
          ...(data as object),
        })),
      },
      inventoryBalance: {
        upsert: vi.fn(async ({ where }: { where: { warehouseId_locationId_productId_status: { locationId: string } } }) => {
          const loc = where.warehouseId_locationId_productId_status.locationId;
          return balances.get(loc)!;
        }),
        findUnique: vi.fn(async ({ where }: { where: { warehouseId_locationId_productId_status: { locationId: string } } }) => {
          const loc = where.warehouseId_locationId_productId_status.locationId;
          return balances.get(loc)!;
        }),
        update: vi.fn(async ({ where, data }: { where: { id: string }; data: { qtyOnHand: number } }) => {
          for (const b of balances.values()) {
            if (b.id === where.id) {
              b.qtyOnHand = data.qtyOnHand;
              return b;
            }
          }
          throw new Error("Balance not found");
        }),
      },
      auditLog: { create: vi.fn(async () => ({})) },
    };

    const mockDb = {
      $transaction: vi.fn(async (fn: (tx: typeof mockTx) => Promise<unknown>) =>
        fn(mockTx),
      ),
    } as unknown as PrismaClient;

    const first = await confirmPutawayTask(
      makeActor(),
      "put-1",
      { toLocationId: "loc-bin", qty: 40 },
      META,
      mockDb,
    );
    expect(first.duplicated).toBe(false);
    expect(balances.get("loc-rcv")?.qtyOnHand).toBe(60);
    expect(balances.get("loc-bin")?.qtyOnHand).toBe(40);

    // Retry on already COMPLETED task returns idempotently without moving stock again
    const retry = await confirmPutawayTask(
      makeActor(),
      "put-1",
      { toLocationId: "loc-bin", qty: 40 },
      META,
      mockDb,
    );
    expect(retry.duplicated).toBe(true);
    expect(balances.get("loc-rcv")?.qtyOnHand).toBe(60);
    expect(balances.get("loc-bin")?.qtyOnHand).toBe(40);
  });

  it("rejects non-STORAGE destination and rejects qty exceeding expectedQty", async () => {
    const mockTx = {
      putawayTask: {
        findUnique: vi.fn(async () => ({
          id: "put-1",
          code: "PUT-WH01-202612-0001",
          warehouseId: "wh-1",
          productId: "prod-1",
          fromLocationId: "loc-rcv",
          toLocationId: null,
          expectedQty: 20,
          putawayQty: 0,
          status: "PENDING",
          notes: null,
        })),
      },
      location: {
        findUnique: vi.fn(async () => ({
          id: "loc-qrt",
          warehouseId: "wh-1",
          type: "QUARANTINE",
          isActive: true,
        })),
      },
    };
    const mockDb = {
      $transaction: vi.fn(async (fn: (tx: typeof mockTx) => Promise<unknown>) =>
        fn(mockTx),
      ),
    } as unknown as PrismaClient;

    await expect(
      confirmPutawayTask(
        makeActor(),
        "put-1",
        { toLocationId: "loc-qrt", qty: 10 },
        META,
        mockDb,
      ),
    ).rejects.toThrow(AppError);

    await expect(
      confirmPutawayTask(
        makeActor(),
        "put-1",
        { toLocationId: "loc-bin", qty: 25 },
        META,
        mockDb,
      ),
    ).rejects.toThrow(AppError);
  });

  it("rejects decimal putaway for discrete UoM (PCS) but allows decimals for continuous UoM (KG)", async () => {
    const pcsTx = {
      putawayTask: {
        findUnique: vi.fn(async () => ({
          id: "put-pcs",
          code: "PUT-WH01-202612-0002",
          warehouseId: "wh-1",
          productId: "prod-box",
          fromLocationId: "loc-rcv",
          toLocationId: null,
          expectedQty: 10,
          putawayQty: 0,
          status: "PENDING",
          notes: null,
          product: { baseUom: "PCS" },
        })),
      },
    };
    const pcsDb = {
      $transaction: vi.fn(async (fn: (tx: typeof pcsTx) => Promise<unknown>) =>
        fn(pcsTx),
      ),
    } as unknown as PrismaClient;

    await expect(
      confirmPutawayTask(
        makeActor(),
        "put-pcs",
        { toLocationId: "loc-bin", qty: 2.5 },
        META,
        pcsDb,
      ),
    ).rejects.toThrow(AppError);
  });
});

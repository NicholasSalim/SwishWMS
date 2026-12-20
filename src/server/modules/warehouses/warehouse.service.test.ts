import { describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "@/server/security/rbac";
import {
  createLocation,
  createWarehouse,
  listLocations,
  listWarehouses,
  setLocationActive,
  setWarehouseActive,
  updateLocation,
} from "./warehouse.service";

const meta = { ipAddress: "127.0.0.1", userAgent: "vitest" };

const adminActor: AuthenticatedActor = {
  userId: "admin-1",
  employeeCode: "EMP-0001",
  email: "admin@company.co.id",
  fullName: "Admin",
  mustChangePassword: false,
  roles: ["SYSTEM_ADMIN"],
  permissions: new Set(["warehouse:read", "warehouse:manage"]),
  warehouseIds: new Set(["wh-1"]),
};

const operatorActor: AuthenticatedActor = {
  userId: "op-1",
  employeeCode: "EMP-0002",
  email: "op@company.co.id",
  fullName: "Operator",
  mustChangePassword: false,
  roles: ["WAREHOUSE_OPERATOR"],
  permissions: new Set(["warehouse:read"]),
  warehouseIds: new Set(["wh-1"]),
};

describe("warehouse.service", () => {
  it("scopes listWarehouses to assigned warehouses for non-managers and returns pagination", async () => {
    const findMany = vi.fn().mockResolvedValue([
      {
        id: "wh-1",
        code: "WH01",
        name: "Gudang Utama",
        address: null,
        timezone: "Asia/Jakarta",
        isActive: true,
        createdAt: new Date("2026-12-02T00:00:00.000Z"),
        _count: { locations: 4, users: 2 },
      },
    ]);
    const count = vi.fn().mockResolvedValue(1);

    const res = await listWarehouses(
      operatorActor,
      { page: 1, pageSize: 25 },
      { warehouse: { findMany, count } } as never,
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { in: ["wh-1"] } }),
        skip: 0,
        take: 25,
      }),
    );
    expect(res.warehouses).toHaveLength(1);
    expect(res.pagination).toEqual({
      page: 1,
      pageSize: 25,
      total: 1,
      totalPages: 1,
    });
  });

  it("forbids non-managers from creating warehouses (403) and accessing unassigned warehouse locations (403)", async () => {
    await expect(
      createWarehouse(
        operatorActor,
        { code: "WH02", name: "Cabang", address: null, timezone: "Asia/Jakarta" },
        meta,
      ),
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      listLocations(operatorActor, "wh-other", { page: 1, pageSize: 25 }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects duplicate warehouse codes with 409", async () => {
    const db = {
      warehouse: { findUnique: vi.fn().mockResolvedValue({ id: "wh-1" }) },
    };

    await expect(
      createWarehouse(
        adminActor,
        { code: "WH01", name: "Dup", address: null, timezone: "Asia/Jakarta" },
        meta,
        db as never,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("creates a warehouse and records WAREHOUSE_CREATED audit log", async () => {
    const auditCreate = vi.fn().mockResolvedValue({});
    const tx = {
      warehouse: {
        create: vi.fn().mockResolvedValue({
          id: "wh-2",
          code: "WH02",
          name: "Gudang Surabaya",
          address: "Jl. Industri 10",
          timezone: "Asia/Jakarta",
          isActive: true,
          createdAt: new Date("2026-12-03T00:00:00.000Z"),
        }),
      },
      auditLog: { create: auditCreate },
    };
    const db = {
      warehouse: { findUnique: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    };

    const res = await createWarehouse(
      adminActor,
      {
        code: "WH02",
        name: "Gudang Surabaya",
        address: "Jl. Industri 10",
        timezone: "Asia/Jakarta",
      },
      meta,
      db as never,
    );

    expect(res.warehouse.code).toBe("WH02");
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "WAREHOUSE_CREATED" }),
      }),
    );
  });

  it("enforces strict location hierarchy levels (parent level must be higher than child)", async () => {
    const db = {
      warehouse: {
        findUnique: vi.fn().mockResolvedValue({ id: "wh-1", isActive: true }),
      },
      location: {
        findFirst: vi.fn().mockResolvedValue({
          id: "loc-bin",
          level: "BIN",
          isActive: true,
          parentId: null,
        }),
      },
    };

    await expect(
      createLocation(
        adminActor,
        "wh-1",
        {
          code: "Z-A",
          name: "Zone A",
          level: "ZONE",
          type: "STORAGE",
          parentId: "loc-bin",
        },
        meta,
        db as never,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects duplicate location codes within the same warehouse (409)", async () => {
    const db = {
      warehouse: {
        findUnique: vi.fn().mockResolvedValue({ id: "wh-1", isActive: true }),
      },
      location: {
        findUnique: vi.fn().mockResolvedValue({ id: "loc-1" }),
      },
    };

    await expect(
      createLocation(
        adminActor,
        "wh-1",
        {
          code: "Z-A",
          name: "Zone A",
          level: "ZONE",
          type: "STORAGE",
          parentId: null,
        },
        meta,
        db as never,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("prevents deactivating a location that still has active child locations", async () => {
    const db = {
      location: {
        findFirst: vi.fn().mockResolvedValue({
          id: "loc-zone",
          isActive: true,
          parent: null,
          _count: { children: 2 },
        }),
      },
    };

    await expect(
      setLocationActive(adminActor, "wh-1", "loc-zone", { isActive: false }, meta, db as never),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("prevents reactivating a child location under an inactive parent", async () => {
    const db = {
      location: {
        findFirst: vi.fn().mockResolvedValue({
          id: "loc-aisle",
          isActive: false,
          warehouse: { id: "wh-1", isActive: true },
          parent: { id: "loc-zone", isActive: false },
          _count: { children: 0 },
        }),
      },
    };

    await expect(
      setLocationActive(adminActor, "wh-1", "loc-aisle", { isActive: true }, meta, db as never),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("prevents reactivating a location inside an inactive warehouse", async () => {
    const db = {
      location: {
        findFirst: vi.fn().mockResolvedValue({
          id: "loc-zone",
          isActive: false,
          warehouse: { id: "wh-1", isActive: false },
          parent: null,
          _count: { children: 0 },
        }),
      },
    };

    await expect(
      setLocationActive(adminActor, "wh-1", "loc-zone", { isActive: true }, meta, db as never),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("prevents deactivating a location that still holds active stock", async () => {
    const db = {
      location: {
        findFirst: vi.fn().mockResolvedValue({
          id: "loc-bin",
          isActive: true,
          warehouse: { id: "wh-1", isActive: true },
          parent: null,
          _count: { children: 0 },
        }),
      },
      inventoryBalance: {
        findFirst: vi.fn().mockResolvedValue({ id: "bal-1" }),
      },
      putawayTask: { findFirst: vi.fn().mockResolvedValue(null) },
      pickingTask: { findFirst: vi.fn().mockResolvedValue(null) },
      internalTransferItem: { findFirst: vi.fn().mockResolvedValue(null) },
      stockCountItem: { findFirst: vi.fn().mockResolvedValue(null) },
      receiving: { findFirst: vi.fn().mockResolvedValue(null) },
      deliveryOrder: { findFirst: vi.fn().mockResolvedValue(null) },
      returnOrder: { findFirst: vi.fn().mockResolvedValue(null) },
      inventoryAdjustmentItem: { findFirst: vi.fn().mockResolvedValue(null) },
    };

    await expect(
      setLocationActive(adminActor, "wh-1", "loc-bin", { isActive: false }, meta, db as never),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("prevents lowering a parent location's level below or equal to its children", async () => {
    const db = {
      location: {
        findFirst: vi.fn().mockResolvedValue({
          id: "loc-zone",
          name: "Zone A",
          level: "ZONE",
          type: "STORAGE",
          parentId: null,
          children: [{ id: "loc-aisle", level: "AISLE" }],
        }),
      },
    };

    await expect(
      updateLocation(
        adminActor,
        "wh-1",
        "loc-zone",
        { level: "AISLE" },
        meta,
        db as never,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("prevents deactivating a warehouse with active STAGED/DISPATCHED shipments or OPEN discrepancies", async () => {
    const makeWhDb = (overrides: Record<string, unknown>) => ({
      warehouse: {
        findUnique: vi.fn().mockResolvedValue({
          id: "wh-1",
          code: "WH01",
          name: "Gudang Utama",
          isActive: true,
        }),
      },
      location: { count: vi.fn().mockResolvedValue(0) },
      inventoryBalance: { findFirst: vi.fn().mockResolvedValue(null) },
      purchaseOrder: { findFirst: vi.fn().mockResolvedValue(null) },
      inboundDelivery: { findFirst: vi.fn().mockResolvedValue(null) },
      discrepancy: { findFirst: vi.fn().mockResolvedValue(null) },
      putawayTask: { findFirst: vi.fn().mockResolvedValue(null) },
      salesOrder: { findFirst: vi.fn().mockResolvedValue(null) },
      deliveryOrder: { findFirst: vi.fn().mockResolvedValue(null) },
      shipment: { findFirst: vi.fn().mockResolvedValue(null) },
      pickingTask: { findFirst: vi.fn().mockResolvedValue(null) },
      internalTransfer: { findFirst: vi.fn().mockResolvedValue(null) },
      stockCount: { findFirst: vi.fn().mockResolvedValue(null) },
      inventoryAdjustment: { findFirst: vi.fn().mockResolvedValue(null) },
      returnOrder: { findFirst: vi.fn().mockResolvedValue(null) },
      ...overrides,
    });

    await expect(
      setWarehouseActive(
        adminActor,
        "wh-1",
        { isActive: false },
        meta,
        makeWhDb({
          shipment: { findFirst: vi.fn().mockResolvedValue({ id: "shp-1" }) },
        }) as never,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      setWarehouseActive(
        adminActor,
        "wh-1",
        { isActive: false },
        meta,
        makeWhDb({
          discrepancy: {
            findFirst: vi.fn().mockResolvedValue({ id: "disc-1" }),
          },
        }) as never,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

import { describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "@/server/security/rbac";
import {
  addProductBarcode,
  addProductUomConversion,
  createProduct,
  generateInternalProductBarcode,
  listProducts,
  setProductActive,
} from "./product.service";

const meta = { ipAddress: "127.0.0.1", userAgent: "vitest" };

const warehouseAdmin: AuthenticatedActor = {
  userId: "wa-1",
  employeeCode: "EMP-0002",
  email: "wa@company.co.id",
  fullName: "Warehouse Admin",
  mustChangePassword: false,
  roles: ["WAREHOUSE_ADMIN"],
  permissions: new Set(["master_data:read", "master_data:manage"]),
  warehouseIds: new Set(["wh-1"]),
};

const operator: AuthenticatedActor = {
  userId: "op-1",
  employeeCode: "EMP-0003",
  email: "op@company.co.id",
  fullName: "Operator",
  mustChangePassword: false,
  roles: ["WAREHOUSE_OPERATOR"],
  permissions: new Set(["master_data:read"]),
  warehouseIds: new Set(["wh-1"]),
};

describe("product.service", () => {
  it("forbids non-managers from creating products (403)", async () => {
    await expect(
      createProduct(
        operator,
        {
          sku: "SKU-001",
          name: "Box",
          description: null,
          categoryId: null,
          baseUom: "PCS",
          minStock: 0,
        },
        meta,
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("paginates product catalog and searches SKU, name, and barcodes", async () => {
    const findMany = vi.fn().mockResolvedValue([
      {
        id: "prod-1",
        sku: "SKU-001",
        name: "Kardus Besar",
        description: null,
        categoryId: null,
        baseUom: "PCS",
        minStock: 10,
        isActive: true,
        createdAt: new Date("2026-12-03T00:00:00.000Z"),
        category: null,
        _count: { barcodes: 1, uomConversions: 1 },
      },
    ]);
    const count = vi.fn().mockResolvedValue(30);

    const res = await listProducts(
      operator,
      { search: "899", page: 2, pageSize: 25 },
      { product: { findMany, count } } as never,
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 25, take: 25 }),
    );
    expect(res.pagination).toEqual({
      page: 2,
      pageSize: 25,
      total: 30,
      totalPages: 2,
    });
  });

  it("rejects duplicate product SKU (409)", async () => {
    const db = {
      product: { findUnique: vi.fn().mockResolvedValue({ id: "prod-1" }) },
    };

    await expect(
      createProduct(
        warehouseAdmin,
        {
          sku: "SKU-001",
          name: "Dup",
          description: null,
          categoryId: null,
          baseUom: "PCS",
          minStock: 0,
        },
        meta,
        db as never,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("rejects UoM conversion matching the product's base UoM (400)", async () => {
    const db = {
      product: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ id: "prod-1", baseUom: "PCS", isActive: true }),
      },
    };

    await expect(
      addProductUomConversion(
        warehouseAdmin,
        "prod-1",
        { uomCode: "PCS", conversionFactor: 1 },
        meta,
        db as never,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects duplicate barcode registration across products (409)", async () => {
    const db = {
      product: {
        findUnique: vi.fn().mockResolvedValue({
          id: "prod-1",
          baseUom: "PCS",
          uomConversions: [{ uomCode: "BOX" }],
        }),
      },
      productBarcode: {
        findUnique: vi
          .fn()
          .mockResolvedValue({ id: "bc-existing", productId: "prod-other" }),
      },
    };

    await expect(
      addProductBarcode(
        warehouseAdmin,
        "prod-1",
        {
          code: "8991234567890",
          barcodeType: "EAN13",
          uomCode: "PCS",
          isPrimary: true,
        },
        meta,
        db as never,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("rejects barcode with unregistered UoM (400)", async () => {
    const db = {
      product: {
        findUnique: vi.fn().mockResolvedValue({
          id: "prod-1",
          baseUom: "PCS",
          uomConversions: [],
        }),
      },
    };

    await expect(
      addProductBarcode(
        warehouseAdmin,
        "prod-1",
        {
          code: "8991234567890",
          barcodeType: "EAN13",
          uomCode: "PALLET",
          isPrimary: false,
        },
        meta,
        db as never,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("generates an internal barcode with SW- prefix and registers it", async () => {
    const barcodeCreate = vi.fn().mockImplementation(async ({ data }) => ({
      id: "bc-1",
      ...data,
      createdAt: new Date("2026-12-03T00:00:00.000Z"),
    }));
    const tx = {
      productBarcode: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        create: barcodeCreate,
      },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };
    const db = {
      product: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({ id: "prod-1", sku: "SKU-001" })
          .mockResolvedValueOnce({
            id: "prod-1",
            baseUom: "PCS",
            uomConversions: [],
          }),
      },
      productBarcode: { findUnique: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    };

    const res = await generateInternalProductBarcode(
      warehouseAdmin,
      "prod-1",
      { uomCode: null, isPrimary: true },
      meta,
      db as never,
    );

    expect(res.barcode.code).toMatch(/^SW-SKU001-[0-9A-F]{6}$/);
    expect(res.barcode.barcodeType).toBe("INTERNAL");
    expect(res.barcode.isPrimary).toBe(true);
  });

  it("prevents deactivating a product with OPEN receiving discrepancies or IN_PROGRESS receiving", async () => {
    const makeProdDb = (overrides: Record<string, unknown>) => ({
      product: {
        findUnique: vi.fn().mockResolvedValue({
          id: "prod-1",
          sku: "SKU-001",
          isActive: true,
        }),
      },
      inventoryBalance: { findFirst: vi.fn().mockResolvedValue(null) },
      inventoryReservation: { findFirst: vi.fn().mockResolvedValue(null) },
      purchaseOrderItem: { findFirst: vi.fn().mockResolvedValue(null) },
      receivingItem: { findFirst: vi.fn().mockResolvedValue(null) },
      discrepancy: { findFirst: vi.fn().mockResolvedValue(null) },
      putawayTask: { findFirst: vi.fn().mockResolvedValue(null) },
      salesOrderItem: { findFirst: vi.fn().mockResolvedValue(null) },
      pickingTask: { findFirst: vi.fn().mockResolvedValue(null) },
      internalTransferItem: { findFirst: vi.fn().mockResolvedValue(null) },
      stockCountItem: { findFirst: vi.fn().mockResolvedValue(null) },
      inventoryAdjustmentItem: { findFirst: vi.fn().mockResolvedValue(null) },
      returnOrderItem: { findFirst: vi.fn().mockResolvedValue(null) },
      ...overrides,
    });

    await expect(
      setProductActive(
        warehouseAdmin,
        "prod-1",
        { isActive: false },
        meta,
        makeProdDb({
          discrepancy: {
            findFirst: vi.fn().mockResolvedValue({ id: "disc-1" }),
          },
        }) as never,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      setProductActive(
        warehouseAdmin,
        "prod-1",
        { isActive: false },
        meta,
        makeProdDb({
          receivingItem: { findFirst: vi.fn().mockResolvedValue({ id: "ri-1" }) },
        }) as never,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

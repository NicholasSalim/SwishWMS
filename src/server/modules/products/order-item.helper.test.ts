import type { PrismaClient } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { resolveOrderItemsWithBaseQty } from "./order-item.helper";

function makeMockDb(products: Array<{
  id: string;
  sku: string;
  name: string;
  baseUom: string;
  isActive: boolean;
  uomConversions: Array<{ uomCode: string; conversionFactor: number }>;
}>) {
  const findMany = vi.fn(async () => products);
  return {
    db: { product: { findMany } } as unknown as PrismaClient,
    findMany,
  };
}

describe("resolveOrderItemsWithBaseQty", () => {
  it("rejects duplicate products on Purchase Order before querying DB with exact message", async () => {
    const { db, findMany } = makeMockDb([]);
    await expect(
      resolveOrderItemsWithBaseQty(
        [
          { productId: "p1", uomCode: "PCS", orderedQty: 5 },
          { productId: "p1", uomCode: "PCS", orderedQty: 3 },
        ],
        db,
        "Purchase Order",
      ),
    ).rejects.toThrow(
      "Produk yang sama tidak boleh muncul lebih dari satu kali pada satu Purchase Order.",
    );
    expect(findMany).not.toHaveBeenCalled();
  });

  it("rejects duplicate products on Sales Order with SKU message", async () => {
    const { db } = makeMockDb([
      {
        id: "p1",
        sku: "SKU-001",
        name: "Item 1",
        baseUom: "PCS",
        isActive: true,
        uomConversions: [],
      },
    ]);
    await expect(
      resolveOrderItemsWithBaseQty(
        [
          { productId: "p1", uomCode: "PCS", orderedQty: 5 },
          { productId: "p1", uomCode: "PCS", orderedQty: 3 },
        ],
        db,
        "Sales Order",
      ),
    ).rejects.toThrow(
      "Produk SKU-001 tidak boleh diduplikasi pada Sales Order yang sama.",
    );
  });

  it("converts non-base UoM quantities to base UoM", async () => {
    const { db } = makeMockDb([
      {
        id: "p1",
        sku: "SKU-001",
        name: "Item 1",
        baseUom: "PCS",
        isActive: true,
        uomConversions: [{ uomCode: "BOX", conversionFactor: 12 }],
      },
    ]);
    const result = await resolveOrderItemsWithBaseQty(
      [{ productId: "p1", uomCode: "box", orderedQty: 3, unitPrice: 10000 }],
      db,
      "Purchase Order",
    );
    expect(result).toEqual([
      {
        productId: "p1",
        uomCode: "BOX",
        orderedQty: 3,
        orderedBaseQty: 36,
        unitPrice: 10000,
        notes: null,
      },
    ]);
  });

  it("rejects inactive products and unknown UoM codes", async () => {
    const { db: inactiveDb } = makeMockDb([
      {
        id: "p1",
        sku: "SKU-OLD",
        name: "Old",
        baseUom: "PCS",
        isActive: false,
        uomConversions: [],
      },
    ]);
    await expect(
      resolveOrderItemsWithBaseQty(
        [{ productId: "p1", uomCode: "PCS", orderedQty: 1 }],
        inactiveDb,
        "Purchase Order",
      ),
    ).rejects.toThrow("tidak aktif");

    const { db: uomDb } = makeMockDb([
      {
        id: "p1",
        sku: "SKU-1",
        name: "Item",
        baseUom: "PCS",
        isActive: true,
        uomConversions: [],
      },
    ]);
    await expect(
      resolveOrderItemsWithBaseQty(
        [{ productId: "p1", uomCode: "PALLET", orderedQty: 1 }],
        uomDb,
        "Sales Order",
      ),
    ).rejects.toThrow("Satuan PALLET tidak terdaftar");
  });

  it("rejects sub-micro quantities that round to zero and huge quantities that exceed DECIMAL(18,6) bounds", async () => {
    const { db } = makeMockDb([
      {
        id: "p1",
        sku: "SKU-KG",
        name: "Bulk Sugar",
        baseUom: "KG",
        isActive: true,
        uomConversions: [{ uomCode: "TON", conversionFactor: 1000 }],
      },
    ]);

    await expect(
      resolveOrderItemsWithBaseQty(
        [{ productId: "p1", uomCode: "KG", orderedQty: 0.0000001 }],
        db,
        "Purchase Order",
      ),
    ).rejects.toThrow("Jumlah pesanan harus lebih besar dari nol.");

    await expect(
      resolveOrderItemsWithBaseQty(
        [{ productId: "p1", uomCode: "TON", orderedQty: 2_000_000 }],
        db,
        "Purchase Order",
      ),
    ).rejects.toThrow("Jumlah pesanan (satuan dasar) terlalu besar.");
  });
});

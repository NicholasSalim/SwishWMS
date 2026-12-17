import type { Prisma, PrismaClient } from "@prisma/client";
import { validationError } from "@/lib/errors";
import { assertValidQtyForUom } from "@/lib/uom";
import {
  decimalToNumber,
  roundQty,
} from "@/server/modules/inventory/inventory.service";

export interface OrderItemInput {
  productId: string;
  uomCode: string;
  orderedQty: number;
  unitPrice?: number | null;
  notes?: string | null;
}

export async function resolveOrderItemsWithBaseQty(
  items: readonly OrderItemInput[],
  db: PrismaClient | Prisma.TransactionClient,
  docLabel: "Purchase Order" | "Sales Order",
) {
  const productIds = Array.from(new Set(items.map((i) => i.productId)));
  if (docLabel === "Purchase Order" && productIds.length !== items.length) {
    throw validationError(
      "Produk yang sama tidak boleh muncul lebih dari satu kali pada satu Purchase Order.",
    );
  }
  const products = await db.product.findMany({
    where: { id: { in: productIds } },
    select: {
      id: true,
      sku: true,
      name: true,
      baseUom: true,
      isActive: true,
      uomConversions: {
        select: { uomCode: true, conversionFactor: true },
      },
    },
  });
  const productMap = new Map(products.map((p) => [p.id, p]));
  const seenProductIds = new Set<string>();

  return items.map((item) => {
    const product = productMap.get(item.productId);
    if (!product) {
      throw validationError(`Produk pada baris ${docLabel} tidak ditemukan.`);
    }
    if (seenProductIds.has(product.id)) {
      throw validationError(
        `Produk ${product.sku} tidak boleh diduplikasi pada ${docLabel} yang sama.`,
      );
    }
    seenProductIds.add(product.id);
    if (!product.isActive) {
      throw validationError(
        `Produk ${product.sku} tidak aktif dan tidak dapat dipesan.`,
      );
    }

    const uomCode = item.uomCode.trim().toUpperCase();
    let factor = 1;
    if (uomCode !== product.baseUom.toUpperCase()) {
      const conv = product.uomConversions.find(
        (c) => c.uomCode.toUpperCase() === uomCode,
      );
      if (!conv) {
        throw validationError(
          `Satuan ${uomCode} tidak terdaftar untuk produk ${product.sku} (satuan dasar: ${product.baseUom}).`,
        );
      }
      factor = decimalToNumber(conv.conversionFactor);
    }

    const MAX_ORDER_QTY = 999_999_999;
    const orderedQty = roundQty(item.orderedQty);
    if (orderedQty <= 0) {
      throw validationError("Jumlah pesanan harus lebih besar dari nol.");
    }
    if (orderedQty > MAX_ORDER_QTY) {
      throw validationError("Jumlah pesanan terlalu besar.");
    }
    assertValidQtyForUom(orderedQty, uomCode, "Jumlah pesanan");
    const orderedBaseQty = roundQty(orderedQty * factor);
    if (orderedBaseQty <= 0) {
      throw validationError(
        "Jumlah pesanan (satuan dasar) harus lebih besar dari nol.",
      );
    }
    if (orderedBaseQty > MAX_ORDER_QTY) {
      throw validationError("Jumlah pesanan (satuan dasar) terlalu besar.");
    }
    assertValidQtyForUom(
      orderedBaseQty,
      product.baseUom,
      "Jumlah pesanan (satuan dasar)",
    );

    return {
      productId: product.id,
      uomCode,
      orderedQty,
      orderedBaseQty,
      unitPrice: item.unitPrice ?? null,
      notes: item.notes ?? null,
    };
  });
}

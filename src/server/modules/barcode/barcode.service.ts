import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { prisma as defaultPrisma } from "@/server/db/prisma";
import {
  assertAuthorized,
  type AuthenticatedActor,
} from "@/server/security/rbac";

export const barcodeLookupSchema = z.object({
  code: z.string().trim().min(1, "Kode barcode tidak boleh kosong.").max(128),
  warehouseId: z.string().trim().min(1).max(64),
  expectedKind: z
    .enum(["PRODUCT", "LOCATION", "PACKAGE", "ANY"])
    .default("ANY"),
  expectedProductId: z.string().trim().min(1).max(64).optional(),
  expectedDeliveryOrderId: z.string().trim().min(1).max(64).optional(),
  expectedLocationType: z
    .enum(["RECEIVING", "STORAGE", "QUARANTINE", "STAGING", "DISPATCH", "DAMAGED"])
    .optional(),
});

export type BarcodeLookupInput = z.infer<typeof barcodeLookupSchema>;

export type BarcodeLookupResult =
  | {
      found: true;
      matched: true;
      kind: "PRODUCT";
      code: string;
      product: {
        id: string;
        sku: string;
        name: string;
        baseUom: string;
      };
      barcodeType: string;
      uomCode: string | null;
    }
  | {
      found: true;
      matched: true;
      kind: "LOCATION";
      code: string;
      location: {
        id: string;
        code: string;
        name: string;
        level: string;
        type: string;
      };
    }
  | {
      found: true;
      matched: true;
      kind: "PACKAGE";
      code: string;
      package: {
        id: string;
        code: string;
        deliveryOrderId: string;
        verifiedAt: string | null;
      };
    }
  | {
      found: boolean;
      matched: false;
      reason:
        | "UNKNOWN_BARCODE"
        | "WRONG_KIND"
        | "WRONG_PRODUCT"
        | "WRONG_PACKAGE"
        | "WRONG_LOCATION_TYPE"
        | "INACTIVE_ENTITY";
      message: string;
    };

/**
 * Unified barcode identification service for smartphone camera, USB
 * keyboard-wedge, Bluetooth HID, and manual fallback inputs.
 * Never mutates inventory — only identifies and validates scan context.
 */
export async function lookupBarcode(
  actor: AuthenticatedActor,
  rawInput: BarcodeLookupInput,
  db: PrismaClient = defaultPrisma,
): Promise<BarcodeLookupResult> {
  const input = barcodeLookupSchema.parse(rawInput);
  assertAuthorized(actor, {
    permission: "barcode:scan",
    warehouseId: input.warehouseId,
  });

  const code = input.code.trim();

  // Execute independent barcode, SKU, location, and package lookups in parallel
  // to avoid 3-4 sequential DB round-trips on warehouse floor scans while
  // preserving exact precedence (productBarcode > product SKU > location > package).
  const [productBarcode, productBySku, location, pkg] = await Promise.all([
    db.productBarcode.findFirst({
      where: { code: { equals: code, mode: "insensitive" } },
      include: {
        product: {
          select: {
            id: true,
            sku: true,
            name: true,
            baseUom: true,
            isActive: true,
          },
        },
      },
    }),
    db.product.findFirst({
      where: { sku: { equals: code, mode: "insensitive" } },
      select: {
        id: true,
        sku: true,
        name: true,
        baseUom: true,
        isActive: true,
      },
    }),
    db.location.findFirst({
      where: {
        warehouseId: input.warehouseId,
        code: { equals: code, mode: "insensitive" },
      },
      select: {
        id: true,
        code: true,
        name: true,
        level: true,
        type: true,
        isActive: true,
      },
    }),
    db.package && typeof db.package.findFirst === "function"
      ? db.package.findFirst({
          where: {
            warehouseId: input.warehouseId,
            code: { equals: code, mode: "insensitive" },
          },
          select: {
            id: true,
            code: true,
            deliveryOrderId: true,
            verifiedAt: true,
          },
        })
      : Promise.resolve(null),
  ]);

  const resolvedProduct = productBarcode
    ? {
        product: productBarcode.product,
        barcodeType: productBarcode.barcodeType,
        uomCode: productBarcode.uomCode,
      }
    : productBySku
      ? {
          product: productBySku,
          barcodeType: "INTERNAL",
          uomCode: productBySku.baseUom,
        }
      : null;

  if (resolvedProduct) {
    if (input.expectedKind !== "PRODUCT" && input.expectedKind !== "ANY") {
      return {
        found: true,
        matched: false,
        reason: "WRONG_KIND",
        message:
          input.expectedKind === "PACKAGE"
            ? `Barcode ${resolvedProduct.product.sku} adalah produk, bukan paket.`
            : `Barcode ${resolvedProduct.product.sku} adalah produk, bukan lokasi gudang.`,
      };
    }
    if (!resolvedProduct.product.isActive) {
      return {
        found: true,
        matched: false,
        reason: "INACTIVE_ENTITY",
        message: `Produk ${resolvedProduct.product.sku} tidak aktif.`,
      };
    }
    if (
      input.expectedProductId &&
      resolvedProduct.product.id !== input.expectedProductId
    ) {
      return {
        found: true,
        matched: false,
        reason: "WRONG_PRODUCT",
        message: `Produk tidak sesuai (terpindai: ${resolvedProduct.product.sku}).`,
      };
    }
    return {
      found: true,
      matched: true,
      kind: "PRODUCT",
      code,
      product: {
        id: resolvedProduct.product.id,
        sku: resolvedProduct.product.sku,
        name: resolvedProduct.product.name,
        baseUom: resolvedProduct.product.baseUom,
      },
      barcodeType: resolvedProduct.barcodeType,
      uomCode: resolvedProduct.uomCode,
    };
  }

  if (location) {
    if (input.expectedKind !== "LOCATION" && input.expectedKind !== "ANY") {
      return {
        found: true,
        matched: false,
        reason: "WRONG_KIND",
        message:
          input.expectedKind === "PACKAGE"
            ? `Barcode ${location.code} adalah lokasi gudang, bukan paket.`
            : `Barcode ${location.code} adalah lokasi gudang, bukan produk.`,
      };
    }
    if (!location.isActive) {
      return {
        found: true,
        matched: false,
        reason: "INACTIVE_ENTITY",
        message: `Lokasi ${location.code} tidak aktif.`,
      };
    }
    if (
      input.expectedLocationType &&
      location.type !== input.expectedLocationType
    ) {
      return {
        found: true,
        matched: false,
        reason: "WRONG_LOCATION_TYPE",
        message: `Lokasi ${location.code} bertipe ${location.type}, bukan ${input.expectedLocationType}.`,
      };
    }
    return {
      found: true,
      matched: true,
      kind: "LOCATION",
      code,
      location: {
        id: location.id,
        code: location.code,
        name: location.name,
        level: location.level,
        type: location.type,
      },
    };
  }

  if (pkg) {
    if (input.expectedKind !== "PACKAGE" && input.expectedKind !== "ANY") {
      return {
        found: true,
        matched: false,
        reason: "WRONG_KIND",
        message: `Barcode ${pkg.code} adalah paket pengiriman, bukan ${input.expectedKind === "PRODUCT" ? "produk" : "lokasi gudang"}.`,
      };
    }
    if (
      input.expectedDeliveryOrderId &&
      pkg.deliveryOrderId !== input.expectedDeliveryOrderId
    ) {
      return {
        found: true,
        matched: false,
        reason: "WRONG_PACKAGE",
        message: `Paket ${pkg.code} bukan milik Delivery Order ini.`,
      };
    }
    return {
      found: true,
      matched: true,
      kind: "PACKAGE",
      code,
      package: {
        id: pkg.id,
        code: pkg.code,
        deliveryOrderId: pkg.deliveryOrderId,
        verifiedAt: pkg.verifiedAt ? pkg.verifiedAt.toISOString() : null,
      },
    };
  }

  return {
    found: false,
    matched: false,
    reason: "UNKNOWN_BARCODE",
    message: `Barcode "${code}" tidak dikenali di gudang ini.`,
  };
}

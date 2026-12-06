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
  expectedKind: z.enum(["PRODUCT", "LOCATION", "ANY"]).default("ANY"),
  expectedProductId: z.string().trim().min(1).max(64).optional(),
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
      found: boolean;
      matched: false;
      reason:
        | "UNKNOWN_BARCODE"
        | "WRONG_KIND"
        | "WRONG_PRODUCT"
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

  // 1. Check registered ProductBarcode (or exact SKU fallback)
  const productBarcode = await db.productBarcode.findUnique({
    where: { code },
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
  });

  const resolvedProduct = productBarcode
    ? {
        product: productBarcode.product,
        barcodeType: productBarcode.barcodeType,
        uomCode: productBarcode.uomCode,
      }
    : await db.product
        .findFirst({
          where: { sku: { equals: code, mode: "insensitive" } },
          select: {
            id: true,
            sku: true,
            name: true,
            baseUom: true,
            isActive: true,
          },
        })
        .then((p) =>
          p ? { product: p, barcodeType: "INTERNAL", uomCode: p.baseUom } : null,
        );

  if (resolvedProduct) {
    if (input.expectedKind === "LOCATION") {
      return {
        found: true,
        matched: false,
        reason: "WRONG_KIND",
        message: `Barcode ${resolvedProduct.product.sku} adalah produk, bukan lokasi gudang.`,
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

  // 2. Check Warehouse Location code within the authorized warehouse
  const location = await db.location.findFirst({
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
  });

  if (location) {
    if (input.expectedKind === "PRODUCT") {
      return {
        found: true,
        matched: false,
        reason: "WRONG_KIND",
        message: `Barcode ${location.code} adalah lokasi gudang, bukan produk.`,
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

  return {
    found: false,
    matched: false,
    reason: "UNKNOWN_BARCODE",
    message: `Barcode "${code}" tidak dikenali di gudang ini.`,
  };
}

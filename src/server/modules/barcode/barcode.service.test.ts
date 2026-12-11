import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { AppError } from "@/lib/errors";
import type { AuthenticatedActor } from "@/server/security/rbac";
import { lookupBarcode } from "./barcode.service";

function makeActor(
  overrides: Partial<AuthenticatedActor> = {},
): AuthenticatedActor {
  return {
    userId: "user-1",
    employeeCode: "EMP-0003",
    email: "ops@example.com",
    fullName: "Operator",
    mustChangePassword: false,
    roles: ["WAREHOUSE_OPERATOR"],
    permissions: new Set(["barcode:scan"]),
    warehouseIds: new Set(["wh-1"]),
    ...overrides,
  };
}

describe("barcode.service", () => {
  it("identifies a registered product barcode and validates expectedProductId", async () => {
    const mockDb = {
      productBarcode: {
        findUnique: vi.fn(async () => ({
          code: "8990001000011",
          barcodeType: "EAN13",
          uomCode: "PCS",
          product: {
            id: "prod-1",
            sku: "PKG-BOX-4030",
            name: "Kardus 40x30x30",
            baseUom: "PCS",
            isActive: true,
          },
        })),
      },
      product: { findFirst: vi.fn(async () => null) },
      location: { findFirst: vi.fn(async () => null) },
    } as unknown as PrismaClient;

    const ok = await lookupBarcode(
      makeActor(),
      {
        code: "8990001000011",
        warehouseId: "wh-1",
        expectedKind: "PRODUCT",
        expectedProductId: "prod-1",
      },
      mockDb,
    );
    expect(ok.matched).toBe(true);
    if (ok.matched && ok.kind === "PRODUCT") {
      expect(ok.product.sku).toBe("PKG-BOX-4030");
    }

    const wrong = await lookupBarcode(
      makeActor(),
      {
        code: "8990001000011",
        warehouseId: "wh-1",
        expectedKind: "PRODUCT",
        expectedProductId: "prod-other",
      },
      mockDb,
    );
    expect(wrong.matched).toBe(false);
    if (!wrong.matched) {
      expect(wrong.reason).toBe("WRONG_PRODUCT");
    }
  });

  it("identifies a warehouse location and rejects wrong location type", async () => {
    const mockDb = {
      productBarcode: { findUnique: vi.fn(async () => null) },
      product: { findFirst: vi.fn(async () => null) },
      location: {
        findFirst: vi.fn(async () => ({
          id: "loc-1",
          code: "RCV-01",
          name: "Dock 1",
          level: "ZONE",
          type: "RECEIVING",
          isActive: true,
        })),
      },
    } as unknown as PrismaClient;

    const wrongType = await lookupBarcode(
      makeActor(),
      {
        code: "RCV-01",
        warehouseId: "wh-1",
        expectedKind: "LOCATION",
        expectedLocationType: "STORAGE",
      },
      mockDb,
    );
    expect(wrongType.matched).toBe(false);
    if (!wrongType.matched) {
      expect(wrongType.reason).toBe("WRONG_LOCATION_TYPE");
    }
  });

  it("returns UNKNOWN_BARCODE and enforces barcode:scan permission & warehouse scope", async () => {
    const emptyDb = {
      productBarcode: { findUnique: vi.fn(async () => null) },
      product: { findFirst: vi.fn(async () => null) },
      location: { findFirst: vi.fn(async () => null) },
    } as unknown as PrismaClient;

    const unknown = await lookupBarcode(
      makeActor(),
      { code: "NO-SUCH-CODE", warehouseId: "wh-1", expectedKind: "ANY" },
      emptyDb,
    );
    expect(unknown.matched).toBe(false);
    if (!unknown.matched) {
      expect(unknown.reason).toBe("UNKNOWN_BARCODE");
    }

    await expect(
      lookupBarcode(
        makeActor({ permissions: new Set(["dashboard:read"]) }),
        { code: "ABC", warehouseId: "wh-1", expectedKind: "ANY" },
        emptyDb,
      ),
    ).rejects.toThrow(AppError);

    await expect(
      lookupBarcode(
        makeActor({ warehouseIds: new Set(["wh-1"]) }),
        { code: "ABC", warehouseId: "wh-2", expectedKind: "ANY" },
        emptyDb,
      ),
    ).rejects.toThrow(AppError);
  });

  it("identifies a shipping package and rejects packages from another Delivery Order", async () => {
    const pkgDb = {
      productBarcode: { findUnique: vi.fn(async () => null) },
      product: { findFirst: vi.fn(async () => null) },
      location: { findFirst: vi.fn(async () => null) },
      package: {
        findFirst: vi.fn(async () => ({
          id: "pkg-1",
          code: "PKG-WH01-202612-0001",
          deliveryOrderId: "do-1",
          verifiedAt: null,
        })),
      },
    } as unknown as PrismaClient;

    const ok = await lookupBarcode(
      makeActor(),
      {
        code: "PKG-WH01-202612-0001",
        warehouseId: "wh-1",
        expectedKind: "PACKAGE",
        expectedDeliveryOrderId: "do-1",
      },
      pkgDb,
    );
    expect(ok.matched).toBe(true);
    if (ok.matched && ok.kind === "PACKAGE") {
      expect(ok.package.code).toBe("PKG-WH01-202612-0001");
    }

    const wrongDo = await lookupBarcode(
      makeActor(),
      {
        code: "PKG-WH01-202612-0001",
        warehouseId: "wh-1",
        expectedKind: "PACKAGE",
        expectedDeliveryOrderId: "do-other",
      },
      pkgDb,
    );
    expect(wrongDo.matched).toBe(false);
    if (!wrongDo.matched) {
      expect(wrongDo.reason).toBe("WRONG_PACKAGE");
    }
  });
});

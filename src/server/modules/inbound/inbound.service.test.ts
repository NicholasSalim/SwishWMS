import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { AppError } from "@/lib/errors";
import type { AuthenticatedActor } from "@/server/security/rbac";
import {
  approvePurchaseOrder,
  cancelPurchaseOrder,
  createPurchaseOrder,
  updatePurchaseOrder,
} from "./po.service";
import {
  createInboundDelivery,
  updateInboundDelivery,
} from "./delivery.service";

const META = { ipAddress: "127.0.0.1", userAgent: "vitest" };

function makeActor(
  overrides: Partial<AuthenticatedActor> = {},
): AuthenticatedActor {
  return {
    userId: "user-1",
    employeeCode: "EMP-0001",
    email: "admin@example.com",
    fullName: "Warehouse Admin",
    mustChangePassword: false,
    roles: ["WAREHOUSE_ADMIN"],
    permissions: new Set([
      "po:read",
      "po:manage",
      "po:approve",
      "inbound_delivery:manage",
    ]),
    warehouseIds: new Set(["wh-1"]),
    ...overrides,
  };
}

describe("inbound po.service & delivery.service", () => {
  it("creates a PO with UoM conversion to orderedBaseQty and writes an audit log", async () => {
    const createdItems: unknown[] = [];
    const auditCalls: unknown[] = [];

    const mockTx = {
      documentSequence: {
        upsert: vi.fn(async () => ({ lastNumber: 1 })),
      },
      purchaseOrder: {
        create: vi.fn(async ({ data }: { data: { code: string; items: { create: unknown[] } } }) => {
          createdItems.push(...data.items.create);
          return { id: "po-1", code: data.code, status: "DRAFT", warehouseId: "wh-1" };
        }),
      },
      auditLog: {
        create: vi.fn(async ({ data }: { data: unknown }) => {
          auditCalls.push(data);
        }),
      },
    };

    const mockDb = {
      warehouse: {
        findUnique: vi.fn(async () => ({
          id: "wh-1",
          code: "WH01",
          timezone: "Asia/Jakarta",
          isActive: true,
        })),
      },
      supplier: {
        findUnique: vi.fn(async () => ({
          id: "sup-1",
          code: "SUP-001",
          name: "PT Kemasan",
          isActive: true,
        })),
      },
      product: {
        findMany: vi.fn(async () => [
          {
            id: "prod-1",
            sku: "PKG-BOX-4030",
            name: "Kardus",
            baseUom: "PCS",
            isActive: true,
            uomConversions: [{ uomCode: "BDL", conversionFactor: 20 }],
          },
        ]),
      },
      $transaction: vi.fn(async (fn: (tx: typeof mockTx) => Promise<unknown>) =>
        fn(mockTx),
      ),
    } as unknown as PrismaClient;

    const po = await createPurchaseOrder(
      makeActor(),
      {
        warehouseId: "wh-1",
        supplierId: "sup-1",
        items: [{ productId: "prod-1", uomCode: "BDL", orderedQty: 5 }],
      },
      META,
      mockDb,
    );

    expect(po.code).toMatch(/^PO-WH01-\d{6}-0001$/);
    expect(po.status).toBe("DRAFT");
    expect(createdItems[0]).toMatchObject({
      productId: "prod-1",
      uomCode: "BDL",
      orderedQty: 5,
      orderedBaseQty: 100,
    });
    expect(auditCalls).toHaveLength(1);
  });

  it("rejects unknown UoM on PO creation and rejects unauthorized warehouse", async () => {
    const mockDb = {
      warehouse: {
        findUnique: vi.fn(async () => ({
          id: "wh-1",
          code: "WH01",
          timezone: "Asia/Jakarta",
          isActive: true,
        })),
      },
      supplier: {
        findUnique: vi.fn(async () => ({
          id: "sup-1",
          code: "SUP-001",
          name: "PT Kemasan",
          isActive: true,
        })),
      },
      product: {
        findMany: vi.fn(async () => [
          {
            id: "prod-1",
            sku: "PKG-BOX-4030",
            name: "Kardus",
            baseUom: "PCS",
            isActive: true,
            uomConversions: [],
          },
        ]),
      },
    } as unknown as PrismaClient;

    await expect(
      createPurchaseOrder(
        makeActor(),
        {
          warehouseId: "wh-1",
          supplierId: "sup-1",
          items: [{ productId: "prod-1", uomCode: "PALLET", orderedQty: 2 }],
        },
        META,
        mockDb,
      ),
    ).rejects.toThrow(AppError);

    await expect(
      createPurchaseOrder(
        makeActor({ warehouseIds: new Set(["wh-1"]) }),
        {
          warehouseId: "wh-2",
          supplierId: "sup-1",
          items: [{ productId: "prod-1", uomCode: "PCS", orderedQty: 2 }],
        },
        META,
        mockDb,
      ),
    ).rejects.toThrow(AppError);
  });

  it("blocks editing or re-approving non-DRAFT POs and blocks cancelling POs with active deliveries", async () => {
    const mockDb = {
      purchaseOrder: {
        findUnique: vi.fn(async () => ({
          id: "po-1",
          code: "PO-WH01-202612-0001",
          warehouseId: "wh-1",
          supplierId: "sup-1",
          status: "APPROVED",
          expectedDate: null,
          notes: null,
          _count: { items: 1 },
          deliveries: [{ id: "del-1" }],
        })),
      },
    } as unknown as PrismaClient;

    await expect(
      updatePurchaseOrder(makeActor(), "po-1", { notes: "edit" }, META, mockDb),
    ).rejects.toThrow(AppError);

    await expect(
      approvePurchaseOrder(makeActor(), "po-1", META, mockDb),
    ).rejects.toThrow(AppError);

    await expect(
      cancelPurchaseOrder(makeActor(), "po-1", META, mockDb),
    ).rejects.toThrow(AppError);
  });

  it("rejects delivery registration on DRAFT PO and succeeds on APPROVED PO", async () => {
    const mockTx = {
      documentSequence: {
        upsert: vi.fn(async () => ({ lastNumber: 3 })),
      },
      inboundDelivery: {
        create: vi.fn(async ({ data }: { data: { code: string; status: string } }) => ({
          id: "del-1",
          code: data.code,
          status: data.status,
          purchaseOrderId: "po-1",
          warehouseId: "wh-1",
        })),
      },
      auditLog: { create: vi.fn(async () => ({})) },
    };

    const draftDb = {
      purchaseOrder: {
        findUnique: vi.fn(async () => ({
          id: "po-1",
          code: "PO-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "DRAFT",
          warehouse: { id: "wh-1", code: "WH01", timezone: "Asia/Jakarta" },
        })),
      },
    } as unknown as PrismaClient;

    await expect(
      createInboundDelivery(
        makeActor(),
        { purchaseOrderId: "po-1", status: "ARRIVED" },
        META,
        draftDb,
      ),
    ).rejects.toThrow(AppError);

    const approvedDb = {
      purchaseOrder: {
        findUnique: vi.fn(async () => ({
          id: "po-1",
          code: "PO-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "APPROVED",
          warehouse: { id: "wh-1", code: "WH01", timezone: "Asia/Jakarta" },
        })),
      },
      $transaction: vi.fn(async (fn: (tx: typeof mockTx) => Promise<unknown>) =>
        fn(mockTx),
      ),
    } as unknown as PrismaClient;

    const created = await createInboundDelivery(
      makeActor(),
      {
        purchaseOrderId: "po-1",
        status: "ARRIVED",
        supplierDeliveryNote: "SJ-001",
      },
      META,
      approvedDb,
    );

    expect(created.code).toMatch(/^INB-WH01-\d{6}-0003$/);
    expect(created.status).toBe("ARRIVED");
  });

  it("rejects registering a duplicate delivery while PO already has an active delivery", async () => {
    const activeDelDb = {
      purchaseOrder: {
        findUnique: vi.fn(async () => ({
          id: "po-1",
          code: "PO-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "APPROVED",
          warehouse: { id: "wh-1", code: "WH01", timezone: "Asia/Jakarta" },
          deliveries: [{ id: "del-open", code: "INB-WH01-202612-0001", status: "ARRIVED" }],
        })),
      },
    } as unknown as PrismaClient;

    await expect(
      createInboundDelivery(
        makeActor(),
        { purchaseOrderId: "po-1", status: "ARRIVED" },
        META,
        activeDelDb,
      ),
    ).rejects.toThrow(AppError);
  });

  it("blocks invalid delivery state transitions (ARRIVED -> SCHEDULED or editing COMPLETED)", async () => {
    const arrivedDb = {
      inboundDelivery: {
        findUnique: vi.fn(async () => ({
          id: "del-1",
          code: "INB-WH01-202612-0001",
          warehouseId: "wh-1",
          status: "ARRIVED",
          arrivedAt: new Date(),
          supplierDeliveryNote: null,
        })),
      },
    } as unknown as PrismaClient;

    await expect(
      updateInboundDelivery(
        makeActor(),
        "del-1",
        { status: "SCHEDULED" },
        META,
        arrivedDb,
      ),
    ).rejects.toThrow(AppError);

    const completedDb = {
      inboundDelivery: {
        findUnique: vi.fn(async () => ({
          id: "del-2",
          code: "INB-WH01-202612-0002",
          warehouseId: "wh-1",
          status: "COMPLETED",
          arrivedAt: new Date(),
          supplierDeliveryNote: null,
        })),
      },
    } as unknown as PrismaClient;

    await expect(
      updateInboundDelivery(
        makeActor(),
        "del-2",
        { status: "CANCELLED" },
        META,
        completedDb,
      ),
    ).rejects.toThrow(AppError);
  });
});

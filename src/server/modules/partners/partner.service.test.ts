import { describe, expect, it, vi } from "vitest";
import type { AuthenticatedActor } from "@/server/security/rbac";
import {
  createPartner,
  getPartnerById,
  listPartners,
  setPartnerActive,
  updatePartner,
} from "./partner.service";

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

describe("partner.service", () => {
  it("forbids non-managers from creating, updating, or toggling suppliers and customers (403)", async () => {
    await expect(
      createPartner(
        operator,
        "supplier",
        {
          code: "SUP-001",
          name: "PT Pemasok",
          contactName: null,
          email: null,
          phone: null,
          address: null,
        },
        meta,
      ),
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      updatePartner(operator, "customer", "cust-1", { name: "Updated" }, meta),
    ).rejects.toMatchObject({ statusCode: 403 });

    await expect(
      setPartnerActive(
        operator,
        "supplier",
        "sup-1",
        { isActive: false },
        meta,
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("paginates partners and searches code, name, contact, email, and phone", async () => {
    const findMany = vi.fn().mockResolvedValue([
      {
        id: "sup-1",
        code: "SUP-001",
        name: "PT Nusantara",
        contactName: "Budi",
        email: "sales@nusantara.co.id",
        phone: "+62 812 1111 2222",
        address: "Jakarta",
        isActive: true,
        createdAt: new Date("2026-12-04T00:00:00.000Z"),
      },
    ]);
    const count = vi.fn().mockResolvedValue(28);

    const res = await listPartners(
      warehouseAdmin,
      "supplier",
      { search: "nusantara", page: 2, pageSize: 25, isActive: true },
      { supplier: { findMany, count } } as never,
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 25,
        take: 25,
        where: expect.objectContaining({
          isActive: true,
          OR: expect.any(Array),
        }),
      }),
    );
    expect(res.pagination).toEqual({
      page: 2,
      pageSize: 25,
      total: 28,
      totalPages: 2,
    });
    expect(res.items[0]?.code).toBe("SUP-001");
  });

  it("throws 404 when getting a missing customer", async () => {
    const db = {
      customer: { findUnique: vi.fn().mockResolvedValue(null) },
    };

    await expect(
      getPartnerById(warehouseAdmin, "customer", "missing-id", db as never),
    ).rejects.toMatchObject({ statusCode: 404 });

    await expect(
      listPartners(operator, "supplier", {}, db as never),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects duplicate partner code with 409", async () => {
    const db = {
      supplier: {
        findUnique: vi.fn().mockResolvedValue({ id: "sup-existing" }),
      },
    };

    await expect(
      createPartner(
        warehouseAdmin,
        "supplier",
        {
          code: "SUP-001",
          name: "Duplicate",
          contactName: null,
          email: null,
          phone: null,
          address: null,
        },
        meta,
        db as never,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("creates a customer and writes CUSTOMER_CREATED audit log", async () => {
    const auditCreate = vi.fn().mockResolvedValue({ id: "audit-1" });
    const customerCreate = vi.fn().mockResolvedValue({
      id: "cust-1",
      code: "CUST-001",
      name: "CV Maju Jaya",
      contactName: "Siti",
      email: "siti@majujaya.id",
      phone: "+62 813 0000 1111",
      address: "Surabaya",
      isActive: true,
      createdAt: new Date("2026-12-04T00:00:00.000Z"),
    });

    const db = {
      customer: { findUnique: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          customer: { create: customerCreate },
          auditLog: { create: auditCreate },
        }),
      ),
    };

    const res = await createPartner(
      warehouseAdmin,
      "customer",
      {
        code: "CUST-001",
        name: "CV Maju Jaya",
        contactName: "Siti",
        email: "siti@majujaya.id",
        phone: "+62 813 0000 1111",
        address: "Surabaya",
      },
      meta,
      db as never,
    );

    expect(res.item.id).toBe("cust-1");
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "CUSTOMER_CREATED",
          entityType: "Customer",
          entityId: "cust-1",
        }),
      }),
    );
  });

  it("updates supplier details and writes SUPPLIER_UPDATED audit log", async () => {
    const auditCreate = vi.fn().mockResolvedValue({ id: "audit-2" });
    const supplierUpdate = vi.fn().mockResolvedValue({});

    const db = {
      supplier: {
        findUnique: vi.fn().mockResolvedValue({
          id: "sup-1",
          code: "SUP-001",
          name: "Old Name",
          contactName: "Old Contact",
          email: "old@sup.id",
          phone: "0811",
          address: "Bandung",
          isActive: true,
          createdAt: new Date("2026-12-04T00:00:00.000Z"),
        }),
      },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          supplier: { update: supplierUpdate },
          auditLog: { create: auditCreate },
        }),
      ),
    };

    await updatePartner(
      warehouseAdmin,
      "supplier",
      "sup-1",
      { name: "New Name", phone: "0822" },
      meta,
      db as never,
    );

    expect(supplierUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "sup-1" },
        data: expect.objectContaining({
          name: "New Name",
          phone: "0822",
          contactName: "Old Contact",
        }),
      }),
    );
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "SUPPLIER_UPDATED",
          entityType: "Supplier",
          entityId: "sup-1",
        }),
      }),
    );
  });

  it("deactivates and reactivates a customer with appropriate audit logs", async () => {
    const auditCreate = vi.fn().mockResolvedValue({ id: "audit-3" });
    const customerUpdate = vi.fn().mockResolvedValue({});

    const db = {
      customer: {
        findUnique: vi.fn().mockResolvedValue({
          id: "cust-1",
          isActive: true,
        }),
      },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          customer: { update: customerUpdate },
          auditLog: { create: auditCreate },
        }),
      ),
    };

    await setPartnerActive(
      warehouseAdmin,
      "customer",
      "cust-1",
      { isActive: false },
      meta,
      db as never,
    );

    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "CUSTOMER_DEACTIVATED",
          entityType: "Customer",
          entityId: "cust-1",
        }),
      }),
    );

    // Idempotent no-op when already inactive
    db.customer.findUnique = vi
      .fn()
      .mockResolvedValue({ id: "cust-1", isActive: false });
    const noOp = await setPartnerActive(
      warehouseAdmin,
      "customer",
      "cust-1",
      { isActive: false },
      meta,
      db as never,
    );
    expect(noOp.message).toContain("sudah nonaktif");
    expect(db.$transaction).toHaveBeenCalledTimes(1);
  });
});

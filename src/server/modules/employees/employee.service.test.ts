import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { InMemoryEmailService } from "@/server/providers/email";
import type { AuthenticatedActor } from "@/server/security/rbac";
import {
  adminRecoverEmployee,
  createEmployee,
  deactivateEmployee,
  listEmployees,
  reactivateEmployee,
  revokeEmployeeSessions,
  updateEmployee,
} from "./employee.service";

const meta = { ipAddress: "127.0.0.1", userAgent: "vitest" };
const fixedNow = new Date("2026-12-02T10:00:00.000Z");

const adminActor: AuthenticatedActor = {
  userId: "admin-1",
  employeeCode: "EMP-0001",
  email: "admin@company.co.id",
  fullName: "Admin Utama",
  mustChangePassword: false,
  roles: ["SYSTEM_ADMIN"],
  permissions: new Set([
    "employee:read",
    "employee:create",
    "employee:update",
    "employee:deactivate",
    "account:recover",
    "session:revoke",
  ]),
  warehouseIds: new Set(["wh-1"]),
};

const operatorActor: AuthenticatedActor = {
  userId: "op-1",
  employeeCode: "EMP-0002",
  email: "op@company.co.id",
  fullName: "Operator",
  mustChangePassword: false,
  roles: ["WAREHOUSE_OPERATOR"],
  permissions: new Set(["dashboard:read", "picking:execute"]),
  warehouseIds: new Set(["wh-1"]),
};

describe("employee.service", () => {
  it("denies non-admin employees from creating accounts (403)", async () => {
    await expect(
      createEmployee(
        operatorActor,
        {
          employeeCode: "EMP-0003",
          email: "new@company.co.id",
          fullName: "Baru",
          roleIds: ["r1"],
          warehouseIds: ["wh-1"],
        },
        meta,
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("creates a pending employee account, stores hashed activation token, and sends invite email", async () => {
    const emailService = new InMemoryEmailService();
    const tokenCreate = vi.fn().mockResolvedValue({});
    const auditCreate = vi.fn().mockResolvedValue({});
    const tx = {
      user: {
        create: vi.fn().mockResolvedValue({
          id: "user-new",
          employeeCode: "EMP-0003",
          email: "siti@company.co.id",
          fullName: "Siti Rahma",
          status: "PENDING_ACTIVATION",
        }),
      },
      accountToken: { create: tokenCreate },
      auditLog: { create: auditCreate },
    };

    const db = {
      $queryRaw: vi.fn().mockResolvedValue([
        { count: 1, expires_at: new Date(fixedNow.getTime() + 60_000) },
      ]),
      user: { findFirst: vi.fn().mockResolvedValue(null) },
      role: { count: vi.fn().mockResolvedValue(1) },
      warehouse: { count: vi.fn().mockResolvedValue(1) },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    };

    const result = await createEmployee(
      adminActor,
      {
        employeeCode: "EMP-0003",
        email: "siti@company.co.id",
        fullName: "Siti Rahma",
        roleIds: ["role-rcv"],
        warehouseIds: ["wh-1"],
      },
      meta,
      {
        db: db as never,
        emailService,
        appUrl: "https://wms.example.com",
        now: () => fixedNow,
      },
    );

    expect(result.employee.status).toBe("PENDING_ACTIVATION");
    expect(tokenCreate).toHaveBeenCalledTimes(1);
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "EMPLOYEE_CREATED" }),
      }),
    );
    expect(emailService.sent).toHaveLength(1);
    expect(emailService.sent[0]?.to).toBe("siti@company.co.id");
    expect(emailService.sent[0]?.text).toContain(
      "https://wms.example.com/activate?token=",
    );
  });

  it("prevents admins from deactivating their own account", async () => {
    await expect(
      deactivateEmployee(adminActor, "admin-1", meta),
    ).rejects.toThrow(AppError);
  });

  it("deactivates target employee and immediately revokes all active sessions and unused tokens", async () => {
    const sessionUpdateMany = vi.fn().mockResolvedValue({ count: 3 });
    const accountTokenUpdateMany = vi.fn().mockResolvedValue({ count: 2 });
    const userUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const tx = {
      user: { updateMany: userUpdateMany },
      accountToken: { updateMany: accountTokenUpdateMany },
      session: { updateMany: sessionUpdateMany },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };

    const db = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: "emp-2",
          status: "ACTIVE",
        }),
      },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    };

    await deactivateEmployee(adminActor, "emp-2", meta, {
      db: db as never,
      emailService: new InMemoryEmailService(),
      appUrl: "https://wms.example.com",
      now: () => fixedNow,
    });

    expect(userUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "emp-2", status: { not: "DEACTIVATED" } },
        data: {
          status: "DEACTIVATED",
          deactivatedAt: fixedNow,
          pendingEmail: null,
        },
      }),
    );
    expect(accountTokenUpdateMany).toHaveBeenCalledWith({
      where: { userId: "emp-2", usedAt: null },
      data: { usedAt: fixedNow },
    });
    expect(sessionUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "emp-2", revokedAt: null },
        data: { revokedAt: fixedNow, revokedReason: "USER_DEACTIVATED" },
      }),
    );
  });

  it("performs audited admin-assisted recovery, updates recovery email when provided, revokes sessions, and alerts old email", async () => {
    const emailService = new InMemoryEmailService();
    const sessionUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const auditCreate = vi.fn().mockResolvedValue({});
    const tx = {
      user: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      accountToken: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        create: vi.fn().mockResolvedValue({}),
      },
      session: { updateMany: sessionUpdateMany },
      auditLog: { create: auditCreate },
    };

    const db = {
      $queryRaw: vi.fn().mockResolvedValue([
        { count: 1, expires_at: new Date(fixedNow.getTime() + 60_000) },
      ]),
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: "emp-2",
          email: "lost@company.co.id",
          fullName: "Andi",
          status: "ACTIVE",
        }),
        findFirst: vi.fn().mockResolvedValue(null),
      },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    };

    await adminRecoverEmployee(
      adminActor,
      "emp-2",
      {
        verificationNote: "Verifikasi KTP tatap muka di kantor gudang",
        newEmail: "recovered@company.co.id",
      },
      meta,
      {
        db: db as never,
        emailService,
        appUrl: "https://wms.example.com",
        now: () => fixedNow,
      },
    );

    expect(tx.user.updateMany).toHaveBeenCalledWith({
      where: { id: "emp-2", status: "ACTIVE" },
      data: { passwordHash: null, pendingEmail: "recovered@company.co.id" },
    });
    expect(sessionUpdateMany).toHaveBeenCalledTimes(1);
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "ADMIN_ACCOUNT_RECOVERY" }),
      }),
    );
    expect(emailService.sent).toHaveLength(2);
    expect(emailService.sent[0]?.to).toBe("recovered@company.co.id");
    expect(emailService.sent[0]?.text).toContain("/reset-password?token=");
    expect(emailService.sent[1]?.to).toBe("lost@company.co.id");
  });

  it("revokes all sessions for an employee when authorized", async () => {
    const sessionUpdateMany = vi.fn().mockResolvedValue({ count: 2 });
    const tx = {
      session: { updateMany: sessionUpdateMany },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };

    const db = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: "emp-2",
          employeeCode: "EMP-0002",
        }),
      },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    };

    await revokeEmployeeSessions(adminActor, "emp-2", meta, {
      db: db as never,
      emailService: new InMemoryEmailService(),
      appUrl: "https://wms.example.com",
      now: () => fixedNow,
    });

    expect(sessionUpdateMany).toHaveBeenCalledTimes(1);
  });

  it("paginates employees at 25 per page and returns pagination metadata", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const count = vi.fn().mockResolvedValue(53);
    const db = { user: { findMany, count } };

    const result = await listEmployees(
      adminActor,
      { page: 2, pageSize: 25, search: "EMP" },
      {
        db: db as never,
        emailService: new InMemoryEmailService(),
        appUrl: "https://wms.example.com",
        now: () => fixedNow,
      },
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 25, take: 25 }),
    );
    expect(result.pagination).toEqual({
      page: 2,
      pageSize: 25,
      total: 53,
      totalPages: 3,
    });
  });

  it("allows admins to update employee email, revokes target sessions and unused tokens, and notifies previous email", async () => {
    const emailService = new InMemoryEmailService();
    const userUpdate = vi.fn().mockResolvedValue({});
    const accountTokenUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const sessionUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const tx = {
      user: { update: userUpdate },
      accountToken: { updateMany: accountTokenUpdateMany },
      session: { updateMany: sessionUpdateMany },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };

    const db = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: "emp-2",
          employeeCode: "EMP-0002",
          email: "old@company.co.id",
          fullName: "Andi",
          roles: [{ roleId: "r-1" }],
          warehouses: [{ warehouseId: "wh-1" }],
        }),
        findFirst: vi.fn().mockResolvedValue(null),
      },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    };

    await updateEmployee(
      adminActor,
      "emp-2",
      { email: "new@company.co.id" },
      meta,
      {
        db: db as never,
        emailService,
        appUrl: "https://wms.example.com",
        now: () => fixedNow,
      },
    );

    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: "emp-2" },
      data: { email: "new@company.co.id", pendingEmail: null },
    });
    expect(accountTokenUpdateMany).toHaveBeenCalledWith({
      where: { userId: "emp-2", usedAt: null },
      data: { usedAt: fixedNow },
    });
    expect(sessionUpdateMany).toHaveBeenCalledTimes(1);
    expect(emailService.sent).toHaveLength(1);
    expect(emailService.sent[0]?.to).toBe("old@company.co.id");
  });

  it("denies non-admin reactivation (403) and rejects reactivating non-deactivated accounts (400)", async () => {
    await expect(
      reactivateEmployee(operatorActor, "emp-2", meta),
    ).rejects.toMatchObject({ statusCode: 403 });

    const dbActive = {
      $queryRaw: vi.fn().mockResolvedValue([
        { count: 1, expires_at: new Date(fixedNow.getTime() + 60_000) },
      ]),
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: "emp-2",
          status: "ACTIVE",
        }),
      },
    };

    await expect(
      reactivateEmployee(adminActor, "emp-2", meta, {
        db: dbActive as never,
        emailService: new InMemoryEmailService(),
        appUrl: "https://wms.example.com",
        now: () => fixedNow,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("reactivates a deactivated employee via fresh activation token, clears passwordHash, and sends /activate email", async () => {
    const emailService = new InMemoryEmailService();
    const userUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const tokenInvalidate = vi.fn().mockResolvedValue({ count: 1 });
    const tokenCreate = vi.fn().mockResolvedValue({});
    const auditCreate = vi.fn().mockResolvedValue({});
    const tx = {
      accountToken: {
        updateMany: tokenInvalidate,
        create: tokenCreate,
      },
      user: { updateMany: userUpdateMany },
      auditLog: { create: auditCreate },
    };

    const db = {
      $queryRaw: vi.fn().mockResolvedValue([
        { count: 1, expires_at: new Date(fixedNow.getTime() + 60_000) },
      ]),
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: "emp-2",
          employeeCode: "EMP-0002",
          email: "andi@company.co.id",
          fullName: "Andi",
          status: "DEACTIVATED",
        }),
      },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    };

    await reactivateEmployee(adminActor, "emp-2", meta, {
      db: db as never,
      emailService,
      appUrl: "https://wms.example.com",
      now: () => fixedNow,
    });

    expect(tokenInvalidate).toHaveBeenCalledTimes(1);
    expect(userUpdateMany).toHaveBeenCalledWith({
      where: { id: "emp-2", status: "DEACTIVATED" },
      data: {
        status: "PENDING_ACTIVATION",
        deactivatedAt: null,
        activatedAt: null,
        pendingEmail: null,
        passwordHash: null,
        mustChangePassword: false,
      },
    });
    expect(tokenCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: "emp-2",
          type: "ACCOUNT_ACTIVATION",
          targetEmail: "andi@company.co.id",
        }),
      }),
    );
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "EMPLOYEE_REACTIVATED" }),
      }),
    );
    expect(emailService.sent).toHaveLength(1);
    expect(emailService.sent[0]?.to).toBe("andi@company.co.id");
    expect(emailService.sent[0]?.text).toContain(
      "https://wms.example.com/activate?token=",
    );
    expect(emailService.sent[0]?.subject).toContain("—");
    expect(emailService.sent[0]?.subject).not.toContain("â€”");
  });

  it("rejects re-deactivating an already DEACTIVATED employee (400)", async () => {
    const db = {
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: "emp-2",
          employeeCode: "EMP-0002",
          email: "andi@company.co.id",
          fullName: "Andi",
          status: "DEACTIVATED",
        }),
      },
    };

    await expect(
      deactivateEmployee(adminActor, "emp-2", meta, {
        db: db as never,
        emailService: new InMemoryEmailService(),
        appUrl: "https://wms.example.com",
        now: () => fixedNow,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns 409 conflict when adminRecoverEmployee races with concurrent status change", async () => {
    const tx = {
      user: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const db = {
      $queryRaw: vi.fn().mockResolvedValue([
        { count: 1, expires_at: new Date(fixedNow.getTime() + 60_000) },
      ]),
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: "emp-2",
          email: "lost@company.co.id",
          fullName: "Andi",
          status: "ACTIVE",
        }),
        findFirst: vi.fn().mockResolvedValue(null),
      },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) =>
        fn(tx),
      ),
    };

    await expect(
      adminRecoverEmployee(
        adminActor,
        "emp-2",
        {
          verificationNote: "Verifikasi KTP tatap muka",
          newEmail: "recovered@company.co.id",
        },
        meta,
        {
          db: db as never,
          emailService: new InMemoryEmailService(),
          appUrl: "https://wms.example.com",
          now: () => fixedNow,
        },
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
});

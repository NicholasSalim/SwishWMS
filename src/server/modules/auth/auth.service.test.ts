import { describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { InMemoryEmailService } from "@/server/providers/email";
import { hashPassword } from "@/server/security/password";
import { hashToken } from "@/server/security/tokens";
import {
  activateAccount,
  changeOwnPassword,
  isValidAccountToken,
  loginWithPassword,
  requestPasswordReset,
  resetPasswordWithToken,
} from "./auth.service";

const meta = { ipAddress: "127.0.0.1", userAgent: "vitest" };
const fixedNow = new Date("2026-12-02T10:00:00.000Z");

function makeAllowAllRateLimit() {
  return vi.fn().mockResolvedValue([
    { count: 1, expires_at: new Date(fixedNow.getTime() + 60_000) },
  ]);
}

describe("auth.service", () => {
  it("logs in an active user with valid credentials and creates a hashed session", async () => {
    const passwordHash = await hashPassword("GudangAman#2026!");
    const sessionCreate = vi.fn().mockResolvedValue({
      id: "sess-1",
      expiresAt: new Date(fixedNow.getTime() + 24 * 3600 * 1000),
    });
    const auditCreate = vi.fn().mockResolvedValue({ id: "audit-1" });

    const db = {
      $queryRaw: makeAllowAllRateLimit(),
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: "user-1",
          employeeCode: "EMP-0001",
          email: "admin@company.co.id",
          fullName: "Budi Santoso",
          passwordHash,
          status: "ACTIVE",
          mustChangePassword: false,
        }),
      },
      session: { create: sessionCreate },
      auditLog: { create: auditCreate },
    };

    const result = await loginWithPassword(
      { email: "admin@company.co.id", password: "GudangAman#2026!" },
      meta,
      {
        db: db as never,
        emailService: new InMemoryEmailService(),
        appUrl: "http://localhost:3000",
        now: () => fixedNow,
      },
    );

    expect(result.sessionId).toBe("sess-1");
    expect(result.user.employeeCode).toBe("EMP-0001");
    expect(sessionCreate).toHaveBeenCalledTimes(1);
    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "LOGIN_SUCCESS" }),
      }),
    );
  });

  it("rejects deactivated users with generic error and logs LOGIN_FAILED", async () => {
    const passwordHash = await hashPassword("GudangAman#2026!");
    const auditCreate = vi.fn().mockResolvedValue({ id: "audit-1" });

    const db = {
      $queryRaw: makeAllowAllRateLimit(),
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: "user-2",
          email: "deact@company.co.id",
          passwordHash,
          status: "DEACTIVATED",
        }),
      },
      auditLog: { create: auditCreate },
    };

    await expect(
      loginWithPassword(
        { email: "deact@company.co.id", password: "GudangAman#2026!" },
        meta,
        {
          db: db as never,
          emailService: new InMemoryEmailService(),
          appUrl: "http://localhost:3000",
          now: () => fixedNow,
        },
      ),
    ).rejects.toThrow(/Email atau kata sandi salah/);

    expect(auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: "LOGIN_FAILED" }),
      }),
    );
  });

  it("returns generic response for forgot-password without revealing unregistered emails and only emails registered address", async () => {
    const emailService = new InMemoryEmailService();
    const tokenCreate = vi.fn().mockResolvedValue({ id: "tok-1" });
    const tx = {
      accountToken: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        create: tokenCreate,
      },
      auditLog: { create: vi.fn().mockResolvedValue({ id: "audit-1" }) },
    };

    const dbUnregistered = {
      $queryRaw: makeAllowAllRateLimit(),
      user: { findUnique: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn(),
    };

    const resUnreg = await requestPasswordReset(
      { email: "unknown@company.co.id" },
      meta,
      {
        db: dbUnregistered as never,
        emailService,
        appUrl: "https://wms.example.com",
        now: () => fixedNow,
      },
    );

    const dbRegistered = {
      $queryRaw: makeAllowAllRateLimit(),
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: "user-1",
          email: "staff@company.co.id",
          fullName: "Siti Rahma",
          status: "ACTIVE",
        }),
      },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<void>) => fn(tx)),
    };

    const resReg = await requestPasswordReset(
      { email: "staff@company.co.id" },
      meta,
      {
        db: dbRegistered as never,
        emailService,
        appUrl: "https://wms.example.com",
        now: () => fixedNow,
      },
    );

    expect(resUnreg.message).toBe(resReg.message);
    expect(emailService.sent).toHaveLength(1);
    expect(emailService.sent[0]?.to).toBe("staff@company.co.id");
    expect(emailService.sent[0]?.text).toContain(
      "https://wms.example.com/reset-password?token=",
    );
    expect(tokenCreate).toHaveBeenCalledTimes(1);
  });

  it("rejects expired or reused password reset tokens", async () => {
    const rawToken = "abcdefghijklmnopqrstuvwxyz123456";
    const db = {
      $queryRaw: makeAllowAllRateLimit(),
      accountToken: {
        findUnique: vi.fn().mockResolvedValue({
          id: "tok-1",
          userId: "user-1",
          type: "PASSWORD_RESET",
          tokenHash: hashToken(rawToken),
          usedAt: new Date("2026-12-02T09:50:00.000Z"),
          expiresAt: new Date("2026-12-02T10:20:00.000Z"),
          user: { status: "ACTIVE", email: "a@b.com", fullName: "A" },
        }),
      },
    };

    await expect(
      resetPasswordWithToken(
        { token: rawToken, password: "NewPassword#2026!" },
        meta,
        {
          db: db as never,
          emailService: new InMemoryEmailService(),
          appUrl: "http://localhost:3000",
          now: () => fixedNow,
        },
      ),
    ).rejects.toThrow(AppError);
  });

  it("activates a pending employee account with a single-use token", async () => {
    const rawToken = "activation_token_1234567890abcdef";
    const userUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const tokenUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const tx = {
      accountToken: { updateMany: tokenUpdateMany },
      user: { updateMany: userUpdateMany },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };

    const db = {
      $queryRaw: makeAllowAllRateLimit(),
      accountToken: {
        findUnique: vi.fn().mockResolvedValue({
          id: "tok-act-1",
          userId: "user-new",
          type: "ACCOUNT_ACTIVATION",
          tokenHash: hashToken(rawToken),
          usedAt: null,
          expiresAt: new Date("2026-12-03T10:00:00.000Z"),
          user: { status: "PENDING_ACTIVATION" },
        }),
      },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<void>) => fn(tx)),
    };

    const res = await activateAccount(
      { token: rawToken, password: "AktivasiBaru#2026!" },
      meta,
      {
        db: db as never,
        emailService: new InMemoryEmailService(),
        appUrl: "http://localhost:3000",
        now: () => fixedNow,
      },
    );

    expect(res.message).toContain("berhasil diaktifkan");
    expect(tokenUpdateMany).toHaveBeenCalledWith({
      where: { id: "tok-act-1", usedAt: null },
      data: { usedAt: fixedNow },
    });
    expect(userUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "user-new", status: "PENDING_ACTIVATION" },
        data: expect.objectContaining({ status: "ACTIVE" }),
      }),
    );
  });

  it("blocks self-service forgot-password while admin recovery pendingEmail is active", async () => {
    const emailService = new InMemoryEmailService();
    const db = {
      $queryRaw: makeAllowAllRateLimit(),
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: "user-1",
          email: "compromised@company.co.id",
          pendingEmail: "recovered@company.co.id",
          fullName: "Andi",
          status: "ACTIVE",
        }),
      },
      $transaction: vi.fn(),
    };

    await requestPasswordReset(
      { email: "compromised@company.co.id" },
      meta,
      {
        db: db as never,
        emailService,
        appUrl: "https://wms.example.com",
        now: () => fixedNow,
      },
    );

    expect(db.$transaction).not.toHaveBeenCalled();
    expect(emailService.sent).toHaveLength(0);
  });

  it("rejects password reset token when targetEmail no longer matches user email or pendingEmail", async () => {
    const rawToken = "stale_email_reset_token_1234567890";
    const db = {
      $queryRaw: makeAllowAllRateLimit(),
      accountToken: {
        findUnique: vi.fn().mockResolvedValue({
          id: "tok-stale",
          userId: "user-1",
          type: "PASSWORD_RESET",
          tokenHash: hashToken(rawToken),
          targetEmail: "old@company.co.id",
          usedAt: null,
          expiresAt: new Date("2026-12-02T10:20:00.000Z"),
          user: {
            status: "ACTIVE",
            email: "new@company.co.id",
            pendingEmail: null,
            fullName: "Andi",
          },
        }),
      },
    };

    await expect(
      resetPasswordWithToken(
        { token: rawToken, password: "NewPassword#2026!" },
        meta,
        {
          db: db as never,
          emailService: new InMemoryEmailService(),
          appUrl: "http://localhost:3000",
          now: () => fixedNow,
        },
      ),
    ).rejects.toThrow(AppError);
  });

  it("changes own password and revokes all other sessions", async () => {
    const currentHash = await hashPassword("OldPassword#2026!");
    const emailService = new InMemoryEmailService();
    const sessionUpdateMany = vi.fn().mockResolvedValue({ count: 2 });
    const tx = {
      user: { update: vi.fn().mockResolvedValue({}) },
      session: { updateMany: sessionUpdateMany },
      auditLog: { create: vi.fn().mockResolvedValue({}) },
    };

    const db = {
      $queryRaw: makeAllowAllRateLimit(),
      user: {
        findUnique: vi.fn().mockResolvedValue({
          id: "user-1",
          email: "ops@company.co.id",
          fullName: "Andi",
          passwordHash: currentHash,
          status: "ACTIVE",
        }),
      },
      $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<void>) => fn(tx)),
    };

    const actor = {
      userId: "user-1",
      employeeCode: "EMP-0001",
      email: "ops@company.co.id",
      fullName: "Andi",
      mustChangePassword: false,
      roles: ["WAREHOUSE_OPERATOR"] as const,
      permissions: new Set(["dashboard:read"] as const),
      warehouseIds: new Set(["wh-1"]),
    };

    await changeOwnPassword(
      actor,
      "sess-current",
      {
        currentPassword: "OldPassword#2026!",
        newPassword: "NewPassword#2026!",
      },
      meta,
      {
        db: db as never,
        emailService,
        appUrl: "http://localhost:3000",
        now: () => fixedNow,
      },
    );

    expect(sessionUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: "user-1",
          id: { not: "sess-current" },
          revokedAt: null,
        },
      }),
    );
    expect(emailService.sent).toHaveLength(1);
    expect(emailService.sent[0]?.to).toBe("ops@company.co.id");
  });

  it("validates account tokens without consuming them and rejects missing, expired, used, or mismatched tokens", async () => {
    const findUnique = vi.fn();
    const db = { accountToken: { findUnique } };
    const deps = {
      db: db as never,
      emailService: new InMemoryEmailService(),
      appUrl: "http://localhost:3000",
      now: () => fixedNow,
    };

    expect(await isValidAccountToken(undefined, "PASSWORD_RESET", deps)).toBe(
      false,
    );
    expect(await isValidAccountToken("short", "PASSWORD_RESET", deps)).toBe(
      false,
    );
    expect(findUnique).not.toHaveBeenCalled();

    const validToken = "valid_opaque_token_1234567890";
    findUnique.mockResolvedValueOnce({
      id: "tok-1",
      type: "PASSWORD_RESET",
      tokenHash: hashToken(validToken),
      usedAt: null,
      expiresAt: new Date("2026-12-02T10:15:00.000Z"),
      targetEmail: null,
      user: { status: "ACTIVE", pendingEmail: null },
    });
    expect(await isValidAccountToken(validToken, "PASSWORD_RESET", deps)).toBe(
      true,
    );

    findUnique.mockResolvedValueOnce({
      id: "tok-2",
      type: "PASSWORD_RESET",
      tokenHash: hashToken(validToken),
      usedAt: fixedNow,
      expiresAt: new Date("2026-12-02T10:15:00.000Z"),
      targetEmail: null,
      user: { status: "ACTIVE", pendingEmail: null },
    });
    expect(await isValidAccountToken(validToken, "PASSWORD_RESET", deps)).toBe(
      false,
    );

    findUnique.mockResolvedValueOnce({
      id: "tok-3",
      type: "ACCOUNT_ACTIVATION",
      tokenHash: hashToken(validToken),
      usedAt: null,
      expiresAt: new Date("2026-12-02T10:15:00.000Z"),
      targetEmail: "new@company.co.id",
      user: {
        status: "PENDING_ACTIVATION",
        email: "new@company.co.id",
        pendingEmail: null,
      },
    });
    expect(
      await isValidAccountToken(validToken, "ACCOUNT_ACTIVATION", deps),
    ).toBe(true);
  });
});

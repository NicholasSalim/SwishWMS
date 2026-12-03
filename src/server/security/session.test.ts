import { describe, expect, it, vi } from "vitest";
import {
  buildSessionCookieOptions,
  createSession,
  revokeAllUserSessions,
  revokeOtherUserSessions,
  validateSessionToken,
} from "./session";
import { hashToken } from "./tokens";

describe("DB-backed session engine", () => {
  const policy = { inactivityHours: 8, maxLifetimeHours: 24 };

  it("creates a session storing only the SHA-256 hash of the opaque token", async () => {
    const create = vi.fn().mockImplementation(async ({ data }) => ({
      id: "sess-1",
      expiresAt: data.expiresAt,
    }));

    const now = new Date("2026-12-02T10:00:00.000Z");
    const result = await createSession(
      { userId: "user-1", ipAddress: "127.0.0.1", userAgent: "vitest" },
      { now, policy, db: { session: { create } } as never },
    );

    expect(result.sessionId).toBe("sess-1");
    expect(result.rawToken.length).toBeGreaterThanOrEqual(40);
    expect(result.expiresAt.toISOString()).toBe("2026-12-03T10:00:00.000Z");

    const stored = create.mock.calls[0]?.[0]?.data as { tokenHash: string };
    expect(stored.tokenHash).toBe(hashToken(result.rawToken));
    expect(stored.tokenHash).not.toBe(result.rawToken);
  });

  it("validates an active session and loads roles, permissions, and active warehouses", async () => {
    const now = new Date("2026-12-02T11:00:00.000Z");
    const update = vi.fn().mockResolvedValue({});
    const findUnique = vi.fn().mockResolvedValue({
      id: "sess-1",
      revokedAt: null,
      lastActiveAt: new Date("2026-12-02T10:30:00.000Z"), // 30m ago -> triggers touch
      expiresAt: new Date("2026-12-03T10:00:00.000Z"),
      user: {
        id: "user-1",
        employeeCode: "EMP-0001",
        email: "admin@example.com",
        fullName: "Admin Gudang",
        mustChangePassword: false,
        status: "ACTIVE",
        roles: [
          {
            role: {
              code: "SYSTEM_ADMIN",
              permissions: [
                { permission: { key: "dashboard:read" } },
                { permission: { key: "employee:create" } },
              ],
            },
          },
        ],
        warehouses: [
          { warehouseId: "wh-1", warehouse: { id: "wh-1", isActive: true } },
          { warehouseId: "wh-2", warehouse: { id: "wh-2", isActive: false } },
        ],
      },
    });

    const validated = await validateSessionToken("raw-token", {
      now,
      policy,
      db: { session: { findUnique, update } } as never,
    });

    expect(validated).not.toBeNull();
    expect(validated?.actor.userId).toBe("user-1");
    expect(validated?.actor.roles).toEqual(["SYSTEM_ADMIN"]);
    expect(validated?.actor.permissions.has("employee:create")).toBe(true);
    expect(validated?.actor.warehouseIds.has("wh-1")).toBe(true);
    expect(validated?.actor.warehouseIds.has("wh-2")).toBe(false);
    expect(update).toHaveBeenCalledWith({
      where: { id: "sess-1" },
      data: { lastActiveAt: now },
    });
  });

  it("rejects and revokes sessions that exceed inactivity timeout", async () => {
    const now = new Date("2026-12-02T19:00:00.000Z"); // 9 hours after lastActiveAt
    const update = vi.fn().mockResolvedValue({});
    const findUnique = vi.fn().mockResolvedValue({
      id: "sess-idle",
      revokedAt: null,
      lastActiveAt: new Date("2026-12-02T10:00:00.000Z"),
      expiresAt: new Date("2026-12-03T10:00:00.000Z"),
      user: { status: "ACTIVE", roles: [], warehouses: [] },
    });

    const validated = await validateSessionToken("raw-token", {
      now,
      policy,
      db: { session: { findUnique, update } } as never,
    });

    expect(validated).toBeNull();
    expect(update).toHaveBeenCalledWith({
      where: { id: "sess-idle" },
      data: { revokedAt: now, revokedReason: "INACTIVITY_TIMEOUT" },
    });
  });

  it("immediately rejects and revokes sessions for deactivated employees", async () => {
    const now = new Date("2026-12-02T11:00:00.000Z");
    const update = vi.fn().mockResolvedValue({});
    const findUnique = vi.fn().mockResolvedValue({
      id: "sess-deact",
      revokedAt: null,
      lastActiveAt: new Date("2026-12-02T10:55:00.000Z"),
      expiresAt: new Date("2026-12-03T10:00:00.000Z"),
      user: { status: "DEACTIVATED", roles: [], warehouses: [] },
    });

    const validated = await validateSessionToken("raw-token", {
      now,
      policy,
      db: { session: { findUnique, update } } as never,
    });

    expect(validated).toBeNull();
    expect(update).toHaveBeenCalledWith({
      where: { id: "sess-deact" },
      data: { revokedAt: now, revokedReason: "USER_INACTIVE" },
    });
  });

  it("revokes all or other user sessions cleanly and builds secure cookie options", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 2 });
    const now = new Date("2026-12-02T12:00:00.000Z");

    await revokeAllUserSessions("user-1", "ADMIN_REVOKED", {
      now,
      db: { session: { updateMany } } as never,
    });
    expect(updateMany).toHaveBeenCalledWith({
      where: { userId: "user-1", revokedAt: null },
      data: { revokedAt: now, revokedReason: "ADMIN_REVOKED" },
    });

    await revokeOtherUserSessions("user-1", "sess-current", "PASSWORD_CHANGED", {
      now,
      db: { session: { updateMany } } as never,
    });
    expect(updateMany).toHaveBeenLastCalledWith({
      where: { userId: "user-1", revokedAt: null, id: { not: "sess-current" } },
      data: { revokedAt: now, revokedReason: "PASSWORD_CHANGED" },
    });

    const cookie = buildSessionCookieOptions(now, true);
    expect(cookie).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      expires: now,
    });
  });
});

import type { PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "@/server/db/prisma";
import type { PermissionKey, RoleCode } from "./permissions";
import type { AuthenticatedActor } from "./rbac";
import { generateOpaqueToken, hashToken } from "./tokens";

export const SESSION_COOKIE_NAME = "swish_wms_session";
const LAST_ACTIVE_TOUCH_INTERVAL_MS = 15 * 60 * 1000;
const DEFAULT_INACTIVITY_HOURS = 8;
const DEFAULT_MAX_LIFETIME_HOURS = 24;

export type SessionRevocationReason =
  | "LOGOUT"
  | "INACTIVITY_TIMEOUT"
  | "USER_INACTIVE"
  | "USER_DEACTIVATED"
  | "PASSWORD_CHANGED"
  | "PASSWORD_RESET"
  | "EMAIL_CHANGED"
  | "ADMIN_REVOKED";

export interface SessionPolicyConfig {
  inactivityHours: number;
  maxLifetimeHours: number;
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function getSessionPolicy(): SessionPolicyConfig {
  return {
    inactivityHours: parsePositiveInt(
      process.env.SESSION_INACTIVITY_HOURS,
      DEFAULT_INACTIVITY_HOURS,
    ),
    maxLifetimeHours: parsePositiveInt(
      process.env.SESSION_MAX_LIFETIME_HOURS,
      DEFAULT_MAX_LIFETIME_HOURS,
    ),
  };
}

export function buildSessionCookieOptions(expiresAt: Date, isProduction: boolean) {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax" as const,
    path: "/",
    expires: expiresAt,
  };
}

export interface CreateSessionInput {
  userId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface CreatedSession {
  sessionId: string;
  rawToken: string;
  expiresAt: Date;
}

export interface ValidatedSession {
  sessionId: string;
  expiresAt: Date;
  actor: AuthenticatedActor;
}

type SessionDbClient = Pick<PrismaClient, "session">;

export async function createSession(
  input: CreateSessionInput,
  options?: {
    now?: Date;
    policy?: SessionPolicyConfig;
    db?: SessionDbClient;
  },
): Promise<CreatedSession> {
  const now = options?.now ?? new Date();
  const policy = options?.policy ?? getSessionPolicy();
  const db = options?.db ?? defaultPrisma;

  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(
    now.getTime() + policy.maxLifetimeHours * 60 * 60 * 1000,
  );

  const session = await db.session.create({
    data: {
      userId: input.userId,
      tokenHash,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
      lastActiveAt: now,
      expiresAt,
    },
    select: { id: true, expiresAt: true },
  });

  if (
    process.env.NODE_ENV !== "test" &&
    Math.random() < 0.02 &&
    typeof db.session.deleteMany === "function"
  ) {
    const pruneBefore = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    try {
      await db.session.deleteMany({
        where: {
          OR: [
            { expiresAt: { lt: pruneBefore } },
            { revokedAt: { lt: pruneBefore } },
          ],
        },
      });
    } catch {
      // Non-fatal probabilistic cleanup of stale sessions.
    }
  }

  return {
    sessionId: session.id,
    rawToken,
    expiresAt: session.expiresAt,
  };
}

export async function validateSessionToken(
  rawToken: string | undefined | null,
  options?: {
    now?: Date;
    policy?: SessionPolicyConfig;
    db?: SessionDbClient;
  },
): Promise<ValidatedSession | null> {
  if (!rawToken || rawToken.trim().length === 0) {
    return null;
  }

  const now = options?.now ?? new Date();
  const policy = options?.policy ?? getSessionPolicy();
  const db = options?.db ?? defaultPrisma;
  const tokenHash = hashToken(rawToken);

  type RawSessionRow = {
    sessionId: string;
    expiresAt: Date;
    lastActiveAt: Date;
    revokedAt: Date | null;
    userId: string;
    employeeCode: string;
    email: string;
    fullName: string;
    userStatus: string;
    mustChangePassword: boolean;
    roleCodes: string[];
    permissionKeys: string[];
    warehouseIds: string[];
  };

  let resolved: RawSessionRow | null = null;

  if ("$queryRaw" in db && typeof db.$queryRaw === "function") {
    const rows = await db.$queryRaw<RawSessionRow[]>`
      SELECT
        s."id" AS "sessionId",
        s."expires_at" AS "expiresAt",
        s."last_active_at" AS "lastActiveAt",
        s."revoked_at" AS "revokedAt",
        u."id" AS "userId",
        u."employee_code" AS "employeeCode",
        u."email" AS "email",
        u."full_name" AS "fullName",
        u."status"::text AS "userStatus",
        u."must_change_password" AS "mustChangePassword",
        COALESCE(
          (SELECT ARRAY_AGG(DISTINCT r."code")
           FROM "user_roles" ur
           INNER JOIN "roles" r ON r."id" = ur."role_id"
           WHERE ur."user_id" = u."id"),
          ARRAY[]::text[]
        ) AS "roleCodes",
        COALESCE(
          (SELECT ARRAY_AGG(DISTINCT p."key")
           FROM "user_roles" ur
           INNER JOIN "role_permissions" rp ON rp."role_id" = ur."role_id"
           INNER JOIN "permissions" p ON p."id" = rp."permission_id"
           WHERE ur."user_id" = u."id"),
          ARRAY[]::text[]
        ) AS "permissionKeys",
        COALESCE(
          (SELECT ARRAY_AGG(DISTINCT uw."warehouse_id")
           FROM "user_warehouses" uw
           INNER JOIN "warehouses" w ON w."id" = uw."warehouse_id"
           WHERE uw."user_id" = u."id" AND w."is_active" = true),
          ARRAY[]::text[]
        ) AS "warehouseIds"
      FROM "sessions" s
      INNER JOIN "users" u ON u."id" = s."user_id"
      WHERE s."token_hash" = ${tokenHash}
      LIMIT 1
    `;
    resolved = rows[0] ?? null;
  } else {
    const session = await db.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            roles: {
              include: {
                role: {
                  include: {
                    permissions: {
                      include: { permission: true },
                    },
                  },
                },
              },
            },
            warehouses: {
              include: { warehouse: { select: { id: true, isActive: true } } },
            },
          },
        },
      },
    });
    if (session) {
      const roleCodes: string[] = [];
      const permissionKeys = new Set<string>();
      for (const userRole of session.user.roles) {
        roleCodes.push(userRole.role.code);
        for (const rolePerm of userRole.role.permissions) {
          permissionKeys.add(rolePerm.permission.key);
        }
      }
      const warehouseIds: string[] = [];
      for (const uw of session.user.warehouses) {
        if (uw.warehouse.isActive) {
          warehouseIds.push(uw.warehouseId);
        }
      }
      resolved = {
        sessionId: session.id,
        expiresAt: session.expiresAt,
        lastActiveAt: session.lastActiveAt,
        revokedAt: session.revokedAt,
        userId: session.user.id,
        employeeCode: session.user.employeeCode,
        email: session.user.email,
        fullName: session.user.fullName,
        userStatus: session.user.status,
        mustChangePassword: session.user.mustChangePassword,
        roleCodes,
        permissionKeys: Array.from(permissionKeys),
        warehouseIds,
      };
    }
  }

  if (!resolved) {
    return null;
  }

  if (resolved.revokedAt !== null) {
    return null;
  }

  const expiresAt = new Date(resolved.expiresAt);
  const lastActiveAt = new Date(resolved.lastActiveAt);

  if (expiresAt <= now) {
    return null;
  }

  const inactivityDeadline = new Date(
    lastActiveAt.getTime() + policy.inactivityHours * 60 * 60 * 1000,
  );
  if (inactivityDeadline <= now) {
    await db.session.update({
      where: { id: resolved.sessionId },
      data: { revokedAt: now, revokedReason: "INACTIVITY_TIMEOUT" },
    });
    return null;
  }

  if (resolved.userStatus !== "ACTIVE") {
    await db.session.update({
      where: { id: resolved.sessionId },
      data: { revokedAt: now, revokedReason: "USER_INACTIVE" },
    });
    return null;
  }

  if (now.getTime() - lastActiveAt.getTime() >= LAST_ACTIVE_TOUCH_INTERVAL_MS) {
    await db.session.update({
      where: { id: resolved.sessionId },
      data: { lastActiveAt: now },
    });
  }

  return {
    sessionId: resolved.sessionId,
    expiresAt,
    actor: {
      userId: resolved.userId,
      employeeCode: resolved.employeeCode,
      email: resolved.email,
      fullName: resolved.fullName,
      mustChangePassword: resolved.mustChangePassword,
      roles: (resolved.roleCodes ?? []) as RoleCode[],
      permissions: new Set((resolved.permissionKeys ?? []) as PermissionKey[]),
      warehouseIds: new Set(resolved.warehouseIds ?? []),
    },
  };
}

async function revokeMatchingSessions(
  where: Record<string, unknown>,
  reason: SessionRevocationReason,
  options?: { now?: Date; db?: SessionDbClient },
): Promise<void> {
  const now = options?.now ?? new Date();
  const db = options?.db ?? defaultPrisma;
  await db.session.updateMany({
    where: { ...where, revokedAt: null },
    data: { revokedAt: now, revokedReason: reason },
  });
}

export async function revokeSession(
  sessionId: string,
  reason: SessionRevocationReason,
  options?: { now?: Date; db?: SessionDbClient },
): Promise<void> {
  return revokeMatchingSessions({ id: sessionId }, reason, options);
}

export async function revokeAllUserSessions(
  userId: string,
  reason: SessionRevocationReason,
  options?: { now?: Date; db?: SessionDbClient },
): Promise<void> {
  return revokeMatchingSessions({ userId }, reason, options);
}

export async function revokeOtherUserSessions(
  userId: string,
  keepSessionId: string,
  reason: SessionRevocationReason,
  options?: { now?: Date; db?: SessionDbClient },
): Promise<void> {
  return revokeMatchingSessions(
    { userId, id: { not: keepSessionId } },
    reason,
    options,
  );
}

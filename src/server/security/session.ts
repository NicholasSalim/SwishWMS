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

  if (!session) {
    return null;
  }

  if (session.revokedAt !== null) {
    return null;
  }

  if (session.expiresAt <= now) {
    return null;
  }

  const inactivityDeadline = new Date(
    session.lastActiveAt.getTime() + policy.inactivityHours * 60 * 60 * 1000,
  );
  if (inactivityDeadline <= now) {
    await db.session.update({
      where: { id: session.id },
      data: { revokedAt: now, revokedReason: "INACTIVITY_TIMEOUT" },
    });
    return null;
  }

  if (session.user.status !== "ACTIVE") {
    await db.session.update({
      where: { id: session.id },
      data: { revokedAt: now, revokedReason: "USER_INACTIVE" },
    });
    return null;
  }

  if (now.getTime() - session.lastActiveAt.getTime() >= LAST_ACTIVE_TOUCH_INTERVAL_MS) {
    await db.session.update({
      where: { id: session.id },
      data: { lastActiveAt: now },
    });
  }

  const roleCodes: RoleCode[] = [];
  const permissions = new Set<PermissionKey>();

  for (const userRole of session.user.roles) {
    roleCodes.push(userRole.role.code as RoleCode);
    for (const rolePerm of userRole.role.permissions) {
      permissions.add(rolePerm.permission.key as PermissionKey);
    }
  }

  const warehouseIds = new Set<string>();
  for (const uw of session.user.warehouses) {
    if (uw.warehouse.isActive) {
      warehouseIds.add(uw.warehouseId);
    }
  }

  return {
    sessionId: session.id,
    expiresAt: session.expiresAt,
    actor: {
      userId: session.user.id,
      employeeCode: session.user.employeeCode,
      email: session.user.email,
      fullName: session.user.fullName,
      mustChangePassword: session.user.mustChangePassword,
      roles: roleCodes,
      permissions,
      warehouseIds,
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

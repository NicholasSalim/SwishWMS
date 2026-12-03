import type { PrismaClient } from "@prisma/client";
import { notFoundError, validationError } from "@/lib/errors";
import { prisma as defaultPrisma } from "@/server/db/prisma";
import type { RequestMeta } from "@/server/http/route";
import { writeAuditLog } from "@/server/security/audit";
import type { AuthenticatedActor } from "@/server/security/rbac";
import { revokeSession } from "@/server/security/session";

export async function listOwnActiveSessions(
  actor: AuthenticatedActor,
  currentSessionId: string,
  db: PrismaClient = defaultPrisma,
  now: Date = new Date(),
) {
  const sessions = await db.session.findMany({
    where: {
      userId: actor.userId,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { lastActiveAt: "desc" },
    select: {
      id: true,
      ipAddress: true,
      userAgent: true,
      lastActiveAt: true,
      expiresAt: true,
      createdAt: true,
    },
  });

  return sessions.map((s) => ({
    id: s.id,
    ipAddress: s.ipAddress,
    userAgent: s.userAgent,
    lastActiveAt: s.lastActiveAt.toISOString(),
    expiresAt: s.expiresAt.toISOString(),
    createdAt: s.createdAt.toISOString(),
    isCurrent: s.id === currentSessionId,
  }));
}

export async function revokeOwnSessionById(
  actor: AuthenticatedActor,
  currentSessionId: string,
  targetSessionId: string,
  meta: RequestMeta,
  db: PrismaClient = defaultPrisma,
  now: Date = new Date(),
) {
  if (targetSessionId === currentSessionId) {
    throw validationError(
      "Gunakan tombol Keluar untuk mengakhiri sesi perangkat ini.",
    );
  }

  const existing = await db.session.findFirst({
    where: {
      id: targetSessionId,
      userId: actor.userId,
      revokedAt: null,
    },
    select: { id: true },
  });

  if (!existing) {
    throw notFoundError("Sesi tidak ditemukan atau sudah dicabut.");
  }

  await db.$transaction(async (tx) => {
    await revokeSession(targetSessionId, "LOGOUT", { now, db: tx });
    await writeAuditLog(
      {
        actorId: actor.userId,
        action: "SESSION_REVOKED_BY_USER",
        entityType: "Session",
        entityId: targetSessionId,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
      tx,
    );
  });

  return { message: "Sesi berhasil dicabut." };
}

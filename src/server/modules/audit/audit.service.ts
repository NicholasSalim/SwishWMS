import type { PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "@/server/db/prisma";
import { normalizePagination, buildPaginationMeta } from "@/server/db/utils";
import {
  assertAuthorized,
  type AuthenticatedActor,
} from "@/server/security/rbac";
import type { ListAuditLogsQuery } from "./audit.schema";

export async function listAuditLogs(
  actor: AuthenticatedActor,
  query: Partial<ListAuditLogsQuery>,
  db: PrismaClient = defaultPrisma,
) {
  assertAuthorized(actor, { permission: "audit_log:read" });

  const { page, pageSize } = normalizePagination(query);

  const where = {
    ...(query.action
      ? { action: { contains: query.action, mode: "insensitive" as const } }
      : {}),
    ...(query.entityType
      ? {
          entityType: {
            contains: query.entityType,
            mode: "insensitive" as const,
          },
        }
      : {}),
  };

  const [entries, total] = await Promise.all([
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        actor: {
          select: { employeeCode: true, fullName: true, email: true },
        },
        warehouse: {
          select: { code: true, name: true },
        },
      },
    }),
    db.auditLog.count({ where }),
  ]);

  const logs = entries.map((entry) => ({
    id: entry.id,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    ipAddress: entry.ipAddress,
    createdAt: entry.createdAt.toISOString(),
    actor: entry.actor,
    warehouse: entry.warehouse,
    before: entry.beforeJson,
    after: entry.afterJson,
    metadata: entry.metadataJson,
  }));

  return {
    logs,
    pagination: buildPaginationMeta(page, pageSize, total),
  };
}

import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "@/server/db/prisma";

const SENSITIVE_KEY_PATTERN =
  /(password|secret|token|authorization|cookie|smtp_?pass|private_?key)/i;

export function redactSensitiveData(value: unknown): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item));
  }

  if (typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        result[key] = "[REDACTED]";
      } else {
        result[key] = redactSensitiveData(val);
      }
    }
    return result;
  }

  return value;
}

export interface AuditLogInput {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  warehouseId?: string | null;
  before?: unknown;
  after?: unknown;
  metadata?: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
}

type AuditDbClient = Pick<PrismaClient, "auditLog"> | Prisma.TransactionClient;

export async function writeAuditLog(
  input: AuditLogInput,
  db: AuditDbClient = defaultPrisma,
) {
  return db.auditLog.create({
    data: {
      actorId: input.actorId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      warehouseId: input.warehouseId ?? null,
      beforeJson:
        input.before !== undefined
          ? (redactSensitiveData(input.before) as Prisma.InputJsonValue)
          : undefined,
      afterJson:
        input.after !== undefined
          ? (redactSensitiveData(input.after) as Prisma.InputJsonValue)
          : undefined,
      metadataJson:
        input.metadata !== undefined
          ? (redactSensitiveData(input.metadata) as Prisma.InputJsonValue)
          : undefined,
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
    },
  });
}

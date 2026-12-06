import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { DEFAULT_TIMEZONE } from "@/lib/format";
import { validationError } from "@/lib/errors";
import { prisma as defaultPrisma } from "@/server/db/prisma";

export type DbClient = PrismaClient | Prisma.TransactionClient;

const ALLOWED_PREFIX_REGEX = /^[A-Z0-9]{2,8}$/;

export function formatPeriodKey(
  date: Date = new Date(),
  timeZone: string = DEFAULT_TIMEZONE,
): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  if (!year || !month) {
    const iso = date.toISOString();
    return `${iso.slice(0, 4)}${iso.slice(5, 7)}`;
  }
  return `${year}${month}`;
}

export function formatDocumentNumber(
  prefix: string,
  warehouseCode: string,
  periodKey: string,
  sequenceNumber: number,
): string {
  return `${prefix}-${warehouseCode}-${periodKey}-${String(sequenceNumber).padStart(4, "0")}`;
}

export interface NextDocumentCodeInput {
  warehouseId: string;
  warehouseCode: string;
  prefix: string;
  date?: Date;
  timeZone?: string;
}

/**
 * Atomically allocates the next per-warehouse, per-month document number
 * in the format `{PREFIX}-{WH_CODE}-{YYYYMM}-{0001}`.
 */
export async function nextDocumentCode(
  input: NextDocumentCodeInput,
  db: DbClient = defaultPrisma,
): Promise<{ code: string; sequenceNumber: number; periodKey: string }> {
  const prefix = input.prefix.trim().toUpperCase();
  const warehouseCode = input.warehouseCode.trim().toUpperCase();

  if (!ALLOWED_PREFIX_REGEX.test(prefix)) {
    throw validationError("Prefix nomor dokumen tidak valid.");
  }
  if (!warehouseCode) {
    throw validationError("Kode gudang wajib diisi untuk penomoran dokumen.");
  }

  const periodKey = formatPeriodKey(
    input.date ?? new Date(),
    input.timeZone ?? DEFAULT_TIMEZONE,
  );

  // Use PostgreSQL atomic UPSERT + RETURNING when $queryRaw is available
  // so concurrent requests never receive duplicate document numbers.
  if ("$queryRaw" in db && typeof db.$queryRaw === "function") {
    const id = `seq_${randomUUID().replace(/-/g, "").slice(0, 20)}`;
    const rows = await db.$queryRaw<Array<{ last_number: number }>>`
      INSERT INTO "document_sequences" ("id", "warehouse_id", "prefix", "period_key", "last_number", "updated_at")
      VALUES (${id}, ${input.warehouseId}, ${prefix}, ${periodKey}, 1, NOW())
      ON CONFLICT ("warehouse_id", "prefix", "period_key")
      DO UPDATE SET
        "last_number" = "document_sequences"."last_number" + 1,
        "updated_at" = NOW()
      RETURNING "last_number"
    `;

    const seqNum = rows[0]?.last_number;
    if (typeof seqNum !== "number" || seqNum < 1) {
      throw new Error("Failed to allocate document sequence number.");
    }

    return {
      code: formatDocumentNumber(prefix, warehouseCode, periodKey, seqNum),
      sequenceNumber: seqNum,
      periodKey,
    };
  }

  // Fallback for unit-test mocks without raw SQL support
  const record = await db.documentSequence.upsert({
    where: {
      warehouseId_prefix_periodKey: {
        warehouseId: input.warehouseId,
        prefix,
        periodKey,
      },
    },
    create: {
      warehouseId: input.warehouseId,
      prefix,
      periodKey,
      lastNumber: 1,
    },
    update: {
      lastNumber: { increment: 1 },
    },
    select: { lastNumber: true },
  });

  return {
    code: formatDocumentNumber(prefix, warehouseCode, periodKey, record.lastNumber),
    sequenceNumber: record.lastNumber,
    periodKey,
  };
}

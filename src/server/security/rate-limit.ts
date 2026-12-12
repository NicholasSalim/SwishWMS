import { randomUUID } from "crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import { rateLimitedError } from "@/lib/errors";
import { prisma as defaultPrisma } from "@/server/db/prisma";

export interface RateLimitPolicy {
  bucketKey: string;
  maxRequests: number;
  windowSeconds: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface RateLimitRow {
  count: number;
  expires_at: Date;
}

export type RateLimitDbClient = Pick<PrismaClient, "$queryRaw">;

/**
 * Atomic PostgreSQL rate limiter using INSERT ... ON CONFLICT DO UPDATE ... RETURNING.
 * Eliminates TOCTOU race conditions across concurrent serverless requests without Redis.
 */
export async function checkRateLimit(
  policy: RateLimitPolicy,
  now: Date = new Date(),
  db: RateLimitDbClient = defaultPrisma,
): Promise<RateLimitResult> {
  const newExpiresAt = new Date(now.getTime() + policy.windowSeconds * 1000);
  const id = randomUUID();

  const rows = await db.$queryRaw<RateLimitRow[]>(Prisma.sql`
    INSERT INTO "rate_limit_entries" ("id", "bucket_key", "count", "window_start", "expires_at")
    VALUES (${id}, ${policy.bucketKey}, 1, ${now}, ${newExpiresAt})
    ON CONFLICT ("bucket_key") DO UPDATE SET
      "count" = CASE
        WHEN "rate_limit_entries"."expires_at" <= ${now} THEN 1
        ELSE "rate_limit_entries"."count" + 1
      END,
      "window_start" = CASE
        WHEN "rate_limit_entries"."expires_at" <= ${now} THEN ${now}
        ELSE "rate_limit_entries"."window_start"
      END,
      "expires_at" = CASE
        WHEN "rate_limit_entries"."expires_at" <= ${now} THEN ${newExpiresAt}
        ELSE "rate_limit_entries"."expires_at"
      END
    RETURNING "count", "expires_at"
  `);

  if (
    process.env.NODE_ENV !== "test" &&
    Math.random() < 0.02 &&
    "$executeRaw" in db &&
    typeof db.$executeRaw === "function"
  ) {
    const pruneBefore = new Date(now.getTime() - 60 * 60 * 1000);
    try {
      await db.$executeRaw(Prisma.sql`
        DELETE FROM "rate_limit_entries"
        WHERE "expires_at" < ${pruneBefore}
      `);
    } catch {
      // Non-fatal probabilistic cleanup; never block rate-limited requests.
    }
  }

  const row = rows[0];
  if (!row) {
    throw new Error("Rate limit query returned no rows.");
  }

  const count = Number(row.count);
  const expiresAt =
    row.expires_at instanceof Date ? row.expires_at : new Date(row.expires_at);

  if (count > policy.maxRequests) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((expiresAt.getTime() - now.getTime()) / 1000),
    );
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, policy.maxRequests - count),
    retryAfterSeconds: 0,
  };
}

export async function enforceRateLimit(
  policy: RateLimitPolicy,
  now: Date = new Date(),
  db: RateLimitDbClient = defaultPrisma,
): Promise<RateLimitResult> {
  const result = await checkRateLimit(policy, now, db);
  if (!result.allowed) {
    throw rateLimitedError(
      "Terlalu banyak percobaan. Silakan coba lagi beberapa saat lagi.",
      result.retryAfterSeconds,
    );
  }
  return result;
}

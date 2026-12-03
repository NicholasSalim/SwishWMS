import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import {
  checkRateLimit,
  enforceRateLimit,
  type RateLimitDbClient,
} from "./rate-limit";

function createFakeAtomicRateLimitDb(): RateLimitDbClient {
  const store = new Map<string, { count: number; expires_at: Date }>();

  return {
    $queryRaw: (async (query: { values?: unknown[] }) => {
      // Values order in INSERT ... ON CONFLICT DO UPDATE:
      // [id, bucketKey, now, newExpiresAt, now, now, now, newExpiresAt]
      const values = query.values ?? [];
      const bucketKey = values[1] as string;
      const now = values[2] as Date;
      const newExpiresAt = values[3] as Date;

      const existing = store.get(bucketKey);
      if (!existing || existing.expires_at <= now) {
        const next = { count: 1, expires_at: newExpiresAt };
        store.set(bucketKey, next);
        return [next];
      }

      const next = {
        count: existing.count + 1,
        expires_at: existing.expires_at,
      };
      store.set(bucketKey, next);
      return [next];
    }) as RateLimitDbClient["$queryRaw"],
  };
}

describe("atomic PostgreSQL-backed rate limiter", () => {
  it("allows up to maxRequests, blocks once exceeded, and resets after window", async () => {
    const db = createFakeAtomicRateLimitDb();
    const policy = {
      bucketKey: "login:ip:127.0.0.1",
      maxRequests: 2,
      windowSeconds: 60,
    };
    const t0 = new Date("2026-12-02T10:00:00.000Z");

    const r1 = await checkRateLimit(policy, t0, db);
    expect(r1).toEqual({ allowed: true, remaining: 1, retryAfterSeconds: 0 });

    const r2 = await checkRateLimit(
      policy,
      new Date(t0.getTime() + 10_000),
      db,
    );
    expect(r2).toEqual({ allowed: true, remaining: 0, retryAfterSeconds: 0 });

    await expect(
      enforceRateLimit(policy, new Date(t0.getTime() + 20_000), db),
    ).rejects.toThrow(AppError);

    // After window expires (61 seconds later), requests are allowed again
    const r4 = await checkRateLimit(
      policy,
      new Date(t0.getTime() + 61_000),
      db,
    );
    expect(r4).toEqual({ allowed: true, remaining: 1, retryAfterSeconds: 0 });
  });
});

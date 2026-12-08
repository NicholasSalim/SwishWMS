import { prisma } from "@/server/db/prisma";
import { logger } from "@/server/logging/logger";

const DEEP_CHECK_TIMEOUT_MS = 3_000;
const DEEP_CHECK_CACHE_TTL_MS = 5_000;

let cachedDeepCheck: {
  ok: boolean;
  dbLatencyMs: number;
  expiresAt: number;
} | null = null;

export function resetHealthCacheForTest(): void {
  cachedDeepCheck = null;
}

export async function probeDatabase(): Promise<{
  ok: boolean;
  dbLatencyMs: number;
}> {
  const now = Date.now();
  if (cachedDeepCheck && now < cachedDeepCheck.expiresAt) {
    return {
      ok: cachedDeepCheck.ok,
      dbLatencyMs: cachedDeepCheck.dbLatencyMs,
    };
  }

  const startedAt = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error("Database health check timed out")),
          DEEP_CHECK_TIMEOUT_MS,
        );
      }),
    ]);
    const dbLatencyMs = Date.now() - startedAt;
    cachedDeepCheck = {
      ok: true,
      dbLatencyMs,
      expiresAt: Date.now() + DEEP_CHECK_CACHE_TTL_MS,
    };
    return { ok: true, dbLatencyMs };
  } catch (err) {
    logger.error("Health deep check failed", { error: err });
    const dbLatencyMs = Date.now() - startedAt;
    cachedDeepCheck = {
      ok: false,
      dbLatencyMs,
      expiresAt: Date.now() + DEEP_CHECK_CACHE_TTL_MS,
    };
    return { ok: false, dbLatencyMs };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

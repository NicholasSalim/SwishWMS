import { NextResponse } from "next/server";
import { rateLimitedError } from "@/lib/errors";
import { probeDatabase } from "@/server/health/probe";
import { extractRequestMeta, handleApiRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

// Lightweight bounded per-instance rate limiter for ?deep=true so health probes
// never depend on DB availability or consume extra DB connections.
const DEEP_HEALTH_WINDOW_MS = 60_000;
const DEEP_HEALTH_MAX_REQUESTS = 30;
const DEEP_HEALTH_MAX_BUCKETS = 500;
const deepHealthBuckets = new Map<string, { count: number; resetAt: number }>();

function checkDeepHealthRateLimit(ip: string): void {
  const now = Date.now();
  const existing = deepHealthBuckets.get(ip);
  if (!existing || existing.resetAt <= now) {
    if (deepHealthBuckets.size >= DEEP_HEALTH_MAX_BUCKETS) {
      for (const [key, entry] of deepHealthBuckets.entries()) {
        if (entry.resetAt <= now) {
          deepHealthBuckets.delete(key);
        }
      }
      if (deepHealthBuckets.size >= DEEP_HEALTH_MAX_BUCKETS) {
        const oldestKey = deepHealthBuckets.keys().next().value;
        if (oldestKey !== undefined) {
          deepHealthBuckets.delete(oldestKey);
        }
      }
    }
    deepHealthBuckets.set(ip, { count: 1, resetAt: now + DEEP_HEALTH_WINDOW_MS });
    return;
  }
  existing.count += 1;
  if (existing.count > DEEP_HEALTH_MAX_REQUESTS) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((existing.resetAt - now) / 1000),
    );
    throw rateLimitedError(
      "Terlalu banyak permintaan pemeriksaan kesehatan.",
      retryAfterSeconds,
    );
  }
}

export async function GET(request: Request) {
  return handleApiRoute(async () => {
    const url = new URL(request.url);
    const deepCheck = url.searchParams.get("deep") === "true";

    if (!deepCheck) {
      return NextResponse.json(
        {
          status: "ok",
          service: "swish-wms",
          timestamp: new Date().toISOString(),
        },
        { status: 200 },
      );
    }

    const meta = extractRequestMeta(request);
    checkDeepHealthRateLimit(meta.ipAddress);

    const probe = await probeDatabase();
    if (!probe.ok) {
      return NextResponse.json(
        {
          status: "degraded",
          service: "swish-wms",
          database: "error",
          timestamp: new Date().toISOString(),
        },
        { status: 503 },
      );
    }

    return NextResponse.json(
      {
        status: "ok",
        service: "swish-wms",
        database: "ok",
        dbLatencyMs: probe.dbLatencyMs,
        timestamp: new Date().toISOString(),
      },
      { status: 200 },
    );
  });
}

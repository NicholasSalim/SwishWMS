import { NextResponse } from "next/server";
import { probeDatabase } from "@/server/health/probe";
import { handleApiRoute } from "@/server/http/route";

export const dynamic = "force-dynamic";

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

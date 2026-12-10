import { NextResponse } from "next/server";
import { validationError } from "@/lib/errors";
import { handleApiRoute, requireSession } from "@/server/http/route";
import { movementReportQuerySchema } from "@/server/modules/reports/reports.schema";
import { getMovementReport } from "@/server/modules/reports/reports.service";
import { enforceRateLimit } from "@/server/security/rate-limit";

export async function GET(request: Request) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    await enforceRateLimit({
      bucketKey: `reports:user:${session.actor.userId}`,
      maxRequests: 60,
      windowSeconds: 60,
    });
    const url = new URL(request.url);
    const rawParams: Record<string, string> = {};
    for (const [k, v] of url.searchParams.entries()) {
      if (v.trim() !== "") {
        rawParams[k] = v;
      }
    }

    const parsed = movementReportQuerySchema.safeParse(rawParams);
    if (!parsed.success) {
      throw validationError(
        parsed.error.issues[0]?.message ??
          "Parameter laporan mutasi stok tidak valid.",
      );
    }

    const result = await getMovementReport(session.actor, parsed.data);
    return NextResponse.json(result);
  });
}

import { handleAuthGet, parseSearchParams } from "@/server/http/route";
import { movementReportQuerySchema } from "@/server/modules/reports/reports.schema";
import { getMovementReport } from "@/server/modules/reports/reports.service";
import { enforceRateLimit } from "@/server/security/rate-limit";

export async function GET(request: Request) {
  return handleAuthGet(async (actor) => {
    await enforceRateLimit({
      bucketKey: `reports:user:${actor.userId}`,
      maxRequests: 60,
      windowSeconds: 60,
    });
    const query = parseSearchParams(
      request,
      movementReportQuerySchema,
      "Parameter laporan pergerakan stok tidak valid.",
    );
    return getMovementReport(actor, query);
  });
}

import { handleAuthGet, parseSearchParams } from "@/server/http/route";
import { performanceReportQuerySchema } from "@/server/modules/reports/reports.schema";
import { getPerformanceReport } from "@/server/modules/reports/reports.service";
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
      performanceReportQuerySchema,
      "Parameter laporan performa tidak valid.",
    );
    return getPerformanceReport(actor, query);
  });
}

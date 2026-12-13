import { handleAuthGet, parseSearchParams } from "@/server/http/route";
import { exceptionsReportQuerySchema } from "@/server/modules/reports/reports.schema";
import { getExceptionsReport } from "@/server/modules/reports/reports.service";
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
      exceptionsReportQuerySchema,
      "Parameter laporan pengecualian tidak valid.",
    );
    return getExceptionsReport(actor, query);
  });
}

import { handleAuthGet, parseSearchParams } from "@/server/http/route";
import { stockReportQuerySchema } from "@/server/modules/reports/reports.schema";
import { getStockReport } from "@/server/modules/reports/reports.service";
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
      stockReportQuerySchema,
      "Parameter laporan stok tidak valid.",
    );
    return getStockReport(actor, query);
  });
}

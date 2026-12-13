import { handleAuthGet, parseSearchParams } from "@/server/http/route";
import { listAuditLogsQuerySchema } from "@/server/modules/audit/audit.schema";
import { listAuditLogs } from "@/server/modules/audit/audit.service";
import { enforceRateLimit } from "@/server/security/rate-limit";

export async function GET(request: Request) {
  return handleAuthGet(async (actor) => {
    await enforceRateLimit({
      bucketKey: `audit-logs:user:${actor.userId}`,
      maxRequests: 60,
      windowSeconds: 60,
    });
    const query = parseSearchParams(request, listAuditLogsQuerySchema, {
      fixedMessage: "Parameter filter log audit tidak valid.",
    });
    return listAuditLogs(actor, query);
  });
}

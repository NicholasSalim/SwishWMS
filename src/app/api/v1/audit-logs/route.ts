import { NextResponse } from "next/server";
import { validationError } from "@/lib/errors";
import { handleApiRoute, requireSession } from "@/server/http/route";
import { listAuditLogsQuerySchema } from "@/server/modules/audit/audit.schema";
import { listAuditLogs } from "@/server/modules/audit/audit.service";
import { enforceRateLimit } from "@/server/security/rate-limit";

export async function GET(request: Request) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    await enforceRateLimit({
      bucketKey: `audit-logs:user:${session.actor.userId}`,
      maxRequests: 60,
      windowSeconds: 60,
    });
    const url = new URL(request.url);
    const parsed = listAuditLogsQuerySchema.safeParse({
      action: url.searchParams.get("action") ?? undefined,
      entityType: url.searchParams.get("entityType") ?? undefined,
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
    });
    if (!parsed.success) {
      throw validationError("Parameter filter log audit tidak valid.");
    }

    const result = await listAuditLogs(session.actor, parsed.data);
    return NextResponse.json(result, { status: 200 });
  });
}

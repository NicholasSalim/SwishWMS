import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { revokeEmployeeSessions } from "@/server/modules/employees/employee.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(request, { context }, async ({ actor, id, meta }) => ({
    status: 200,
    body: await revokeEmployeeSessions(actor, id, meta),
  }));
}

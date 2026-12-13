import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { deactivateEmployee } from "@/server/modules/employees/employee.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(request, { context }, async ({ actor, id, meta }) => ({
    status: 200,
    body: await deactivateEmployee(actor, id, meta),
  }));
}

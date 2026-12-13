import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { adminRecoverEmployeeSchema } from "@/server/modules/employees/employee.schema";
import { adminRecoverEmployee } from "@/server/modules/employees/employee.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: adminRecoverEmployeeSchema },
    async ({ actor, id, body, meta }) => ({
      status: 200,
      body: await adminRecoverEmployee(actor, id, body, meta),
    }),
  );
}

import {
  handleAuthGet,
  handleAuthMutation,
  parseRouteId,
  type IdRouteContext,
} from "@/server/http/route";
import { updateEmployeeSchema } from "@/server/modules/employees/employee.schema";
import {
  getEmployeeById,
  updateEmployee,
} from "@/server/modules/employees/employee.service";

export async function GET(_request: Request, context: IdRouteContext) {
  return handleAuthGet(async (actor) => ({
    employee: await getEmployeeById(
      actor,
      parseRouteId((await context.params).id),
    ),
  }));
}

export async function PATCH(request: Request, context: IdRouteContext) {
  return handleAuthMutation(
    request,
    { context, schema: updateEmployeeSchema },
    ({ session, actor, id, body, meta }) =>
      updateEmployee(actor, id, body, meta, {
        currentSessionId: session.sessionId,
      }),
  );
}

import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { updateEmployeeSchema } from "@/server/modules/employees/employee.schema";
import {
  getEmployeeById,
  updateEmployee,
} from "@/server/modules/employees/employee.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const id = parseRouteId((await context.params).id);
    const employee = await getEmployeeById(session.actor, id);
    return NextResponse.json({ employee }, { status: 200 });
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const id = parseRouteId((await context.params).id);
    const input = await parseJsonBody(request, updateEmployeeSchema);
    const meta = extractRequestMeta(request);
    const result = await updateEmployee(session.actor, id, input, meta, {
      currentSessionId: session.sessionId,
    });
    return NextResponse.json(result, { status: 200 });
  });
}

import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { adminRecoverEmployeeSchema } from "@/server/modules/employees/employee.schema";
import { adminRecoverEmployee } from "@/server/modules/employees/employee.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const id = parseRouteId((await context.params).id);
    const input = await parseJsonBody(request, adminRecoverEmployeeSchema);
    const meta = extractRequestMeta(request);
    const result = await adminRecoverEmployee(session.actor, id, input, meta);
    return NextResponse.json(result, { status: 200 });
  });
}

import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { revokeEmployeeSessions } from "@/server/modules/employees/employee.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const id = parseRouteId((await context.params).id);
    const meta = extractRequestMeta(request);
    const result = await revokeEmployeeSessions(session.actor, id, meta);
    return NextResponse.json(result, { status: 200 });
  });
}

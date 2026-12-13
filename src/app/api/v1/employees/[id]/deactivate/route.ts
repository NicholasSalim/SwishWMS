import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { deactivateEmployee } from "@/server/modules/employees/employee.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const id = parseRouteId((await context.params).id);
    const meta = extractRequestMeta(request);
    return withIdempotency(
      {
        request,
        actorId: session.actor.userId,
        action: `POST /api/v1/employees/${id}/deactivate`,
        requestPayload: { id },
      },
      async () => {
        const result = await deactivateEmployee(session.actor, id, meta);
        return { status: 200, body: result };
      },
    );
  });
}

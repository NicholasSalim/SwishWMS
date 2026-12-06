import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { resolveDiscrepancySchema } from "@/server/modules/inbound/receiving.schema";
import { resolveDiscrepancy } from "@/server/modules/inbound/receiving.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const discrepancyId = parseRouteId(id);
    const body = await parseJsonBody(request, resolveDiscrepancySchema);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: body },
      async () => {
        const resolved = await resolveDiscrepancy(
          session.actor,
          discrepancyId,
          body,
          extractRequestMeta(request),
        );
        return { status: 200, body: { discrepancy: resolved } };
      },
    );
  });
}

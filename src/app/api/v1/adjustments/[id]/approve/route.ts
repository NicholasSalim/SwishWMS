import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { approveAndPostAdjustment } from "@/server/modules/inventory-control/adjustment.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const adjId = parseRouteId(id);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: { id: adjId, action: "approve" } },
      async () => {
        const posted = await approveAndPostAdjustment(
          session.actor,
          adjId,
          extractRequestMeta(request),
        );
        return { status: 200, body: { adjustment: posted } };
      },
    );
  });
}

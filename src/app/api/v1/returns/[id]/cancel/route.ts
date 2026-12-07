import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { cancelReturn } from "@/server/modules/inventory-control/return.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const retId = parseRouteId(id);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: { id: retId, action: "cancel" } },
      async () => {
        const cancelled = await cancelReturn(
          session.actor,
          retId,
          extractRequestMeta(request),
        );
        return { status: 200, body: { returnOrder: cancelled } };
      },
    );
  });
}

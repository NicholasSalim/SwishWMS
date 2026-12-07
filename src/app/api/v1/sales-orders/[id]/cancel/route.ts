import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { cancelSalesOrder } from "@/server/modules/outbound/so.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const soId = parseRouteId(id);

    return withIdempotency(
      {
        request,
        actorId: session.actor.userId,
        requestPayload: { id: soId, action: "cancel" },
      },
      async () => {
        const cancelled = await cancelSalesOrder(
          session.actor,
          soId,
          extractRequestMeta(request),
        );
        return { status: 200, body: { salesOrder: cancelled } };
      },
    );
  });
}

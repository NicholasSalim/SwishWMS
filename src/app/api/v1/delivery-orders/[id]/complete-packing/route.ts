import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { completeDeliveryOrderPacking } from "@/server/modules/outbound/delivery-order.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const doId = parseRouteId(id);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: { id: doId, action: "complete-packing" } },
      async () => {
        const updated = await completeDeliveryOrderPacking(
          session.actor,
          doId,
          extractRequestMeta(request),
        );
        return { status: 200, body: { deliveryOrder: updated } };
      },
    );
  });
}

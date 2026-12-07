import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { verifyCheckingSchema } from "@/server/modules/outbound/outbound.schema";
import { verifyDeliveryOrderChecking } from "@/server/modules/outbound/delivery-order.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const doId = parseRouteId(id);
    const body = await parseJsonBody(request, verifyCheckingSchema);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: { id: doId, ...body } },
      async () => {
        const updated = await verifyDeliveryOrderChecking(
          session.actor,
          doId,
          body,
          extractRequestMeta(request),
        );
        return { status: 200, body: { deliveryOrder: updated } };
      },
    );
  });
}

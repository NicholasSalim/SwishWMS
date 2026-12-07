import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { dispatchShipment } from "@/server/modules/outbound/shipment.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const shipmentId = parseRouteId(id);
    return withIdempotency(
      {
        request,
        actorId: session.actor.userId,
        requestPayload: { id: shipmentId, action: "dispatch" },
      },
      async () => {
        const result = await dispatchShipment(
          session.actor,
          shipmentId,
          extractRequestMeta(request),
        );
        return { status: 200, body: result };
      },
    );
  });
}

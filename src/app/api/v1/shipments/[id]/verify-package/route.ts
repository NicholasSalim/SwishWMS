import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { verifyPackageSchema } from "@/server/modules/outbound/outbound.schema";
import { verifyShipmentPackage } from "@/server/modules/outbound/shipment.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const shipmentId = parseRouteId(id);
    const body = await parseJsonBody(request, verifyPackageSchema);
    return withIdempotency(
      {
        request,
        actorId: session.actor.userId,
        requestPayload: { id: shipmentId, ...body },
      },
      async () => {
        const result = await verifyShipmentPackage(
          session.actor,
          shipmentId,
          body,
          extractRequestMeta(request),
        );
        return { status: 200, body: result };
      },
    );
  });
}

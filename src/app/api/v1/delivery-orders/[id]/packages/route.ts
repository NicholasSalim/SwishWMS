import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { createPackageSchema } from "@/server/modules/outbound/outbound.schema";
import { createDeliveryOrderPackage } from "@/server/modules/outbound/delivery-order.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const doId = parseRouteId(id);
    const body = await parseJsonBody(request, createPackageSchema);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: { id: doId, ...body } },
      async () => {
        const pkg = await createDeliveryOrderPackage(
          session.actor,
          doId,
          body,
          extractRequestMeta(request),
        );
        return { status: 201, body: { package: pkg } };
      },
    );
  });
}

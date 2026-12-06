import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { approvePurchaseOrder } from "@/server/modules/inbound/po.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const poId = parseRouteId(id);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: { id: poId } },
      async () => {
        const approved = await approvePurchaseOrder(
          session.actor,
          poId,
          extractRequestMeta(request),
        );
        return { status: 200, body: { purchaseOrder: approved } };
      },
    );
  });
}

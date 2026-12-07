import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { submitStockCount } from "@/server/modules/inventory-control/stock-count.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const countId = parseRouteId(id);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: { id: countId, action: "submit" } },
      async () => {
        const updated = await submitStockCount(
          session.actor,
          countId,
          extractRequestMeta(request),
        );
        return { status: 200, body: { stockCount: updated } };
      },
    );
  });
}

import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { recordStockCountItemsSchema } from "@/server/modules/inventory-control/inventory-control.schema";
import { recordStockCountItems } from "@/server/modules/inventory-control/stock-count.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const countId = parseRouteId(id);
    const body = await parseJsonBody(request, recordStockCountItemsSchema);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: { id: countId, ...body } },
      async () => {
        const result = await recordStockCountItems(
          session.actor,
          countId,
          body,
          extractRequestMeta(request),
        );
        return { status: 200, body: result };
      },
    );
  });
}

import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { rejectAdjustmentSchema } from "@/server/modules/inventory-control/inventory-control.schema";
import { rejectAdjustment } from "@/server/modules/inventory-control/adjustment.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const adjId = parseRouteId(id);
    const body = await parseJsonBody(request, rejectAdjustmentSchema);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: { id: adjId, ...body } },
      async () => {
        const updated = await rejectAdjustment(
          session.actor,
          adjId,
          body,
          extractRequestMeta(request),
        );
        return { status: 200, body: { adjustment: updated } };
      },
    );
  });
}

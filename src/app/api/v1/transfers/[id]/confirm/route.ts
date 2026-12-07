import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { confirmTransfer } from "@/server/modules/inventory-control/transfer.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const transferId = parseRouteId(id);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: { id: transferId, action: "confirm" } },
      async () => {
        const completed = await confirmTransfer(
          session.actor,
          transferId,
          extractRequestMeta(request),
        );
        return { status: 200, body: { transfer: completed } };
      },
    );
  });
}

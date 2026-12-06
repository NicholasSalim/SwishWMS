import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { recordReceivingItemSchema } from "@/server/modules/inbound/receiving.schema";
import { recordReceivingItem } from "@/server/modules/inbound/receiving.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const receivingId = parseRouteId(id);
    const body = await parseJsonBody(request, recordReceivingItemSchema);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: body },
      async () => {
        const item = await recordReceivingItem(
          session.actor,
          receivingId,
          body,
          extractRequestMeta(request),
        );
        return { status: 200, body: { item } };
      },
    );
  });
}

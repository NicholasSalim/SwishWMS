import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { inspectReturnSchema } from "@/server/modules/inventory-control/inventory-control.schema";
import { inspectReturn } from "@/server/modules/inventory-control/return.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const retId = parseRouteId(id);
    const body = await parseJsonBody(request, inspectReturnSchema);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: { id: retId, ...body } },
      async () => {
        const updated = await inspectReturn(
          session.actor,
          retId,
          body,
          extractRequestMeta(request),
        );
        return { status: 200, body: { returnOrder: updated } };
      },
    );
  });
}

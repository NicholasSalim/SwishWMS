import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { approveSalesOrderSchema } from "@/server/modules/outbound/outbound.schema";
import { approveSalesOrder } from "@/server/modules/outbound/so.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const soId = parseRouteId(id);

    const parsed = await parseJsonBody(request, approveSalesOrderSchema, {
      allowEmpty: true,
    });

    return withIdempotency(
      {
        request,
        actorId: session.actor.userId,
        requestPayload: { id: soId, ...parsed },
      },
      async () => {
        const result = await approveSalesOrder(
          session.actor,
          soId,
          parsed,
          extractRequestMeta(request),
        );
        return { status: 200, body: result };
      },
    );
  });
}

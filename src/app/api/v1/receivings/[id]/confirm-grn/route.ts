import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { confirmGrnSchema } from "@/server/modules/inbound/receiving.schema";
import { confirmGrn } from "@/server/modules/inbound/receiving.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const receivingId = parseRouteId(id);
    const parsed = await parseJsonBody(request, confirmGrnSchema, {
      allowEmpty: true,
    });
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: parsed },
      async () => {
        const result = await confirmGrn(
          session.actor,
          receivingId,
          parsed,
          extractRequestMeta(request),
        );
        return { status: 200, body: result };
      },
    );
  });
}

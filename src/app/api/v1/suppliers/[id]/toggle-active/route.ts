import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { togglePartnerActiveSchema } from "@/server/modules/partners/partner.schema";
import { setPartnerActive } from "@/server/modules/partners/partner.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const id = parseRouteId((await context.params).id);
    const input = await parseJsonBody(request, togglePartnerActiveSchema);
    const meta = extractRequestMeta(request);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: input },
      async () => {
        const result = await setPartnerActive(
          session.actor,
          "supplier",
          id,
          input,
          meta,
        );
        return { status: 200, body: result };
      },
    );
  });
}

import { validationError } from "@/lib/errors";
import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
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

    let rawBody: unknown = {};
    const text = await request.text();
    if (text.trim() !== "") {
      try {
        rawBody = JSON.parse(text);
      } catch {
        throw validationError("Format JSON pada body permintaan tidak valid.");
      }
    }
    const parsed = approveSalesOrderSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw validationError(
        parsed.error.issues[0]?.message ?? "Payload persetujuan tidak valid.",
      );
    }

    return withIdempotency(
      {
        request,
        actorId: session.actor.userId,
        requestPayload: { id: soId, ...parsed.data },
      },
      async () => {
        const result = await approveSalesOrder(
          session.actor,
          soId,
          parsed.data,
          extractRequestMeta(request),
        );
        return { status: 200, body: result };
      },
    );
  });
}

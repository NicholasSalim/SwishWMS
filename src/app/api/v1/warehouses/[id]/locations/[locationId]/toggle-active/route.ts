import { localizeResponseMessage } from "@/i18n/server-en";
import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  getRequestLocale,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { toggleActiveSchema } from "@/server/modules/warehouses/warehouse.schema";
import { setLocationActive } from "@/server/modules/warehouses/warehouse.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; locationId: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id, locationId } = await context.params;
    const warehouseId = parseRouteId(id);
    const parsedLocationId = parseRouteId(locationId);
    const input = await parseJsonBody(request, toggleActiveSchema);
    const meta = extractRequestMeta(request);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: input },
      async () => {
        const result = await setLocationActive(
          session.actor,
          warehouseId,
          parsedLocationId,
          input,
          meta,
        );
        const locale = await getRequestLocale();
        return { status: 200, body: localizeResponseMessage(result, locale) };
      },
    );
  });
}

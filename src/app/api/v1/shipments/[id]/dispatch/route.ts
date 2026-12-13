import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { dispatchShipment } from "@/server/modules/outbound/shipment.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(request, { context }, async ({ actor, id, meta }) => ({
    status: 200,
    body: await dispatchShipment(actor, id, meta),
  }));
}

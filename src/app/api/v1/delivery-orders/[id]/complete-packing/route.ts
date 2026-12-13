import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { completeDeliveryOrderPacking } from "@/server/modules/outbound/delivery-order.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(request, { context }, async ({ actor, id, meta }) => ({
    status: 200,
    body: { deliveryOrder: await completeDeliveryOrderPacking(actor, id, meta) },
  }));
}

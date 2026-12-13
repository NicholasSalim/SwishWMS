import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { verifyCheckingSchema } from "@/server/modules/outbound/outbound.schema";
import { verifyDeliveryOrderChecking } from "@/server/modules/outbound/delivery-order.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: verifyCheckingSchema },
    async ({ actor, id, body, meta }) => ({
      status: 200,
      body: { deliveryOrder: await verifyDeliveryOrderChecking(actor, id, body, meta) },
    }),
  );
}

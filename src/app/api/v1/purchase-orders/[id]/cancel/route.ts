import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { cancelPurchaseOrder } from "@/server/modules/inbound/po.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(request, { context }, async ({ actor, id, meta }) => ({
    status: 200,
    body: { purchaseOrder: await cancelPurchaseOrder(actor, id, meta) },
  }));
}

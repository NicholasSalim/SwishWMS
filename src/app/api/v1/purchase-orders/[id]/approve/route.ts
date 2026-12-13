import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { approvePurchaseOrder } from "@/server/modules/inbound/po.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(request, { context }, async ({ actor, id, meta }) => ({
    status: 200,
    body: { purchaseOrder: await approvePurchaseOrder(actor, id, meta) },
  }));
}

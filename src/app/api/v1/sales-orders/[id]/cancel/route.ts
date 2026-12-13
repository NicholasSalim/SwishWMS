import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { cancelSalesOrder } from "@/server/modules/outbound/so.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(request, { context }, async ({ actor, id, meta }) => ({
    status: 200,
    body: { salesOrder: await cancelSalesOrder(actor, id, meta) },
  }));
}

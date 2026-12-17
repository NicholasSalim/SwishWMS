import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { cancelStockCount } from "@/server/modules/inventory-control/stock-count.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context },
    async ({ actor, id, meta }) => ({
      status: 200,
      body: await cancelStockCount(actor, id, meta),
    }),
  );
}


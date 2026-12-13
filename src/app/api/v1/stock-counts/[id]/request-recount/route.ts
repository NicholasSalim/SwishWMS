import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { requestRecountSchema } from "@/server/modules/inventory-control/inventory-control.schema";
import { requestStockRecount } from "@/server/modules/inventory-control/stock-count.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: requestRecountSchema },
    async ({ actor, id, body, meta }) => ({
      status: 200,
      body: await requestStockRecount(actor, id, body, meta),
    }),
  );
}

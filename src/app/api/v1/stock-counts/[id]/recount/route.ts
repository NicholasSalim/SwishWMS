import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { recordRecountSchema } from "@/server/modules/inventory-control/inventory-control.schema";
import { recordStockRecount } from "@/server/modules/inventory-control/stock-count.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: recordRecountSchema },
    async ({ actor, id, body, meta }) => ({
      status: 200,
      body: await recordStockRecount(actor, id, body, meta),
    }),
  );
}

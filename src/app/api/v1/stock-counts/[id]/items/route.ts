import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { recordStockCountItemsSchema } from "@/server/modules/inventory-control/inventory-control.schema";
import { recordStockCountItems } from "@/server/modules/inventory-control/stock-count.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: recordStockCountItemsSchema },
    async ({ actor, id, body, meta }) => ({
      status: 200,
      body: await recordStockCountItems(actor, id, body, meta),
    }),
  );
}

import {
  handleAuthGet,
  handleIdempotentPost,
  parseSearchParams,
} from "@/server/http/route";
import {
  createStockCountSchema,
  listStockCountsQuerySchema,
} from "@/server/modules/inventory-control/inventory-control.schema";
import {
  createStockCount,
  listStockCounts,
} from "@/server/modules/inventory-control/stock-count.service";

export async function GET(request: Request) {
  return handleAuthGet((actor) =>
    listStockCounts(actor, parseSearchParams(request, listStockCountsQuerySchema)),
  );
}

export async function POST(request: Request) {
  return handleIdempotentPost(
    request,
    { schema: createStockCountSchema },
    async ({ actor, body, meta }) => ({
      status: 201,
      body: { stockCount: await createStockCount(actor, body, meta) },
    }),
  );
}

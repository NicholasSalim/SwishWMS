import {
  handleAuthGet,
  handleIdempotentPost,
  parseSearchParams,
} from "@/server/http/route";
import {
  createSalesOrderSchema,
  listSalesOrdersQuerySchema,
} from "@/server/modules/outbound/outbound.schema";
import {
  createSalesOrder,
  listSalesOrders,
} from "@/server/modules/outbound/so.service";

export async function GET(request: Request) {
  return handleAuthGet((actor) =>
    listSalesOrders(actor, parseSearchParams(request, listSalesOrdersQuerySchema)),
  );
}

export async function POST(request: Request) {
  return handleIdempotentPost(
    request,
    { schema: createSalesOrderSchema },
    async ({ actor, body, meta }) => ({
      status: 201,
      body: { salesOrder: await createSalesOrder(actor, body, meta) },
    }),
  );
}

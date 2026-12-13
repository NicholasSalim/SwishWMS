import {
  handleAuthGet,
  handleIdempotentPost,
  parseSearchParams,
} from "@/server/http/route";
import {
  createPurchaseOrderSchema,
  listPurchaseOrdersQuerySchema,
} from "@/server/modules/inbound/inbound.schema";
import {
  createPurchaseOrder,
  listPurchaseOrders,
} from "@/server/modules/inbound/po.service";

export async function GET(request: Request) {
  return handleAuthGet((actor) =>
    listPurchaseOrders(actor, parseSearchParams(request, listPurchaseOrdersQuerySchema)),
  );
}

export async function POST(request: Request) {
  return handleIdempotentPost(
    request,
    { schema: createPurchaseOrderSchema },
    async ({ actor, body, meta }) => ({
      status: 201,
      body: { purchaseOrder: await createPurchaseOrder(actor, body, meta) },
    }),
  );
}

import {
  handleAuthGet,
  handleIdempotentPost,
  parseSearchParams,
} from "@/server/http/route";
import {
  createDeliveryOrderSchema,
  listDeliveryOrdersQuerySchema,
} from "@/server/modules/outbound/outbound.schema";
import {
  createDeliveryOrder,
  listDeliveryOrders,
} from "@/server/modules/outbound/delivery-order.service";

export async function GET(request: Request) {
  return handleAuthGet((actor) =>
    listDeliveryOrders(
      actor,
      parseSearchParams(request, listDeliveryOrdersQuerySchema),
    ),
  );
}

export async function POST(request: Request) {
  return handleIdempotentPost(
    request,
    { schema: createDeliveryOrderSchema },
    async ({ actor, body, meta }) => ({
      status: 201,
      body: { deliveryOrder: await createDeliveryOrder(actor, body, meta) },
    }),
  );
}

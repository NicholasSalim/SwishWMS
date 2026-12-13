import {
  handleAuthGet,
  handleIdempotentPost,
  parseSearchParams,
} from "@/server/http/route";
import {
  createInboundDeliverySchema,
  listInboundDeliveriesQuerySchema,
} from "@/server/modules/inbound/inbound.schema";
import {
  createInboundDelivery,
  listInboundDeliveries,
} from "@/server/modules/inbound/delivery.service";

export async function GET(request: Request) {
  return handleAuthGet((actor) =>
    listInboundDeliveries(
      actor,
      parseSearchParams(request, listInboundDeliveriesQuerySchema),
    ),
  );
}

export async function POST(request: Request) {
  return handleIdempotentPost(
    request,
    { schema: createInboundDeliverySchema },
    async ({ actor, body, meta }) => ({
      status: 201,
      body: { delivery: await createInboundDelivery(actor, body, meta) },
    }),
  );
}

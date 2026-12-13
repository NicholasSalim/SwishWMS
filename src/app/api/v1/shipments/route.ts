import {
  handleAuthGet,
  handleIdempotentPost,
  parseSearchParams,
} from "@/server/http/route";
import {
  createShipmentSchema,
  listShipmentsQuerySchema,
} from "@/server/modules/outbound/outbound.schema";
import {
  createShipment,
  listShipments,
} from "@/server/modules/outbound/shipment.service";

export async function GET(request: Request) {
  return handleAuthGet((actor) =>
    listShipments(actor, parseSearchParams(request, listShipmentsQuerySchema)),
  );
}

export async function POST(request: Request) {
  return handleIdempotentPost(
    request,
    { schema: createShipmentSchema },
    async ({ actor, body, meta }) => ({
      status: 201,
      body: { shipment: await createShipment(actor, body, meta) },
    }),
  );
}

import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { verifyPackageSchema } from "@/server/modules/outbound/outbound.schema";
import { verifyShipmentPackage } from "@/server/modules/outbound/shipment.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: verifyPackageSchema },
    async ({ actor, id, body, meta }) => ({
      status: 200,
      body: await verifyShipmentPackage(actor, id, body, meta),
    }),
  );
}

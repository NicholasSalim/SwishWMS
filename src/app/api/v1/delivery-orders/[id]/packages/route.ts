import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { createPackageSchema } from "@/server/modules/outbound/outbound.schema";
import { createDeliveryOrderPackage } from "@/server/modules/outbound/delivery-order.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: createPackageSchema },
    async ({ actor, id, body, meta }) => ({
      status: 201,
      body: { package: await createDeliveryOrderPackage(actor, id, body, meta) },
    }),
  );
}

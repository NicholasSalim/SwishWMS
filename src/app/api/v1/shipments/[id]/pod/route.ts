import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { recordPodSchema } from "@/server/modules/outbound/outbound.schema";
import { recordProofOfDelivery } from "@/server/modules/outbound/shipment.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: recordPodSchema },
    async ({ actor, id, body, meta }) => ({
      status: 201,
      body: { pod: await recordProofOfDelivery(actor, id, body, meta) },
    }),
  );
}

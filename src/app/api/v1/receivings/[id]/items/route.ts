import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { recordReceivingItemSchema } from "@/server/modules/inbound/receiving.schema";
import { recordReceivingItem } from "@/server/modules/inbound/receiving.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: recordReceivingItemSchema },
    async ({ actor, id, body, meta }) => ({
      status: 200,
      body: { item: await recordReceivingItem(actor, id, body, meta) },
    }),
  );
}

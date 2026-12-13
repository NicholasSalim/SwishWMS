import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { confirmPutawaySchema } from "@/server/modules/inbound/putaway.schema";
import { confirmPutawayTask } from "@/server/modules/inbound/putaway.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: confirmPutawaySchema },
    async ({ actor, id, body, meta }) => ({
      status: 200,
      body: await confirmPutawayTask(actor, id, body, meta),
    }),
  );
}

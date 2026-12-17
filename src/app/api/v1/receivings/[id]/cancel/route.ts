import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { cancelReceiving } from "@/server/modules/inbound/receiving.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context },
    async ({ actor, id, meta }) => ({
      status: 200,
      body: await cancelReceiving(actor, id, meta),
    }),
  );
}

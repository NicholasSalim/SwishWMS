import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { reverseGrnSchema } from "@/server/modules/inbound/receiving.schema";
import { reverseGrn } from "@/server/modules/inbound/receiving.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: reverseGrnSchema },
    async ({ actor, id, body, meta }) => ({
      status: 200,
      body: await reverseGrn(actor, id, body, meta),
    }),
  );
}

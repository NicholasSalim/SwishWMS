import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { confirmGrnSchema } from "@/server/modules/inbound/receiving.schema";
import { confirmGrn } from "@/server/modules/inbound/receiving.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: confirmGrnSchema, allowEmpty: true },
    async ({ actor, id, body, meta }) => ({
      status: 200,
      body: await confirmGrn(actor, id, body, meta),
    }),
  );
}

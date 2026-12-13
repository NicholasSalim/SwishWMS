import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { togglePartnerActiveSchema } from "@/server/modules/partners/partner.schema";
import { setPartnerActive } from "@/server/modules/partners/partner.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: togglePartnerActiveSchema },
    async ({ actor, id, body, meta }) => ({
      status: 200,
      body: await setPartnerActive(actor, "customer", id, body, meta),
    }),
  );
}

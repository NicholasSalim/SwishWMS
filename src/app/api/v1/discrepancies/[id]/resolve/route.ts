import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { resolveDiscrepancySchema } from "@/server/modules/inbound/receiving.schema";
import { resolveDiscrepancy } from "@/server/modules/inbound/receiving.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: resolveDiscrepancySchema },
    async ({ actor, id, body, meta }) => ({
      status: 200,
      body: { discrepancy: await resolveDiscrepancy(actor, id, body, meta) },
    }),
  );
}

import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { completeReturn } from "@/server/modules/inventory-control/return.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(request, { context }, async ({ actor, id, meta }) => ({
    status: 200,
    body: { returnOrder: await completeReturn(actor, id, meta) },
  }));
}

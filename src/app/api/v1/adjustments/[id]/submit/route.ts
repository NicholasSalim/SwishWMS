import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { submitAdjustment } from "@/server/modules/inventory-control/adjustment.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(request, { context }, async ({ actor, id, meta }) => ({
    status: 200,
    body: { adjustment: await submitAdjustment(actor, id, meta) },
  }));
}

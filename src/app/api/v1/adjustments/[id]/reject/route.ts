import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { rejectAdjustmentSchema } from "@/server/modules/inventory-control/inventory-control.schema";
import { rejectAdjustment } from "@/server/modules/inventory-control/adjustment.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: rejectAdjustmentSchema },
    async ({ actor, id, body, meta }) => ({
      status: 200,
      body: { adjustment: await rejectAdjustment(actor, id, body, meta) },
    }),
  );
}

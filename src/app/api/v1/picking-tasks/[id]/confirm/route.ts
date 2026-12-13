import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { confirmPickingTaskSchema } from "@/server/modules/outbound/outbound.schema";
import { confirmPickingTask } from "@/server/modules/outbound/picking.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: confirmPickingTaskSchema },
    async ({ actor, id, body, meta }) => ({
      status: 200,
      body: await confirmPickingTask(actor, id, body, meta),
    }),
  );
}

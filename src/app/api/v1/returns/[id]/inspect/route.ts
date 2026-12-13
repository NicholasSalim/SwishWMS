import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { inspectReturnSchema } from "@/server/modules/inventory-control/inventory-control.schema";
import { inspectReturn } from "@/server/modules/inventory-control/return.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: inspectReturnSchema },
    async ({ actor, id, body, meta }) => ({
      status: 200,
      body: { returnOrder: await inspectReturn(actor, id, body, meta) },
    }),
  );
}

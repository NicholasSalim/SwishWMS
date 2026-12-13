import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { approveSalesOrderSchema } from "@/server/modules/outbound/outbound.schema";
import { approveSalesOrder } from "@/server/modules/outbound/so.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: approveSalesOrderSchema, allowEmpty: true },
    async ({ actor, id, body, meta }) => ({
      status: 200,
      body: await approveSalesOrder(actor, id, body, meta),
    }),
  );
}

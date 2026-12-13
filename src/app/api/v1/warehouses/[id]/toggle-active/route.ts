import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { toggleActiveSchema } from "@/server/modules/warehouses/warehouse.schema";
import { setWarehouseActive } from "@/server/modules/warehouses/warehouse.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: toggleActiveSchema },
    async ({ actor, id, body, meta }) => ({
      status: 200,
      body: await setWarehouseActive(actor, id, body, meta),
    }),
  );
}

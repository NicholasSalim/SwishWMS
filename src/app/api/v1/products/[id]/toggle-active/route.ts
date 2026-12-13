import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { toggleActiveSchema } from "@/server/modules/products/product.schema";
import { setProductActive } from "@/server/modules/products/product.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: toggleActiveSchema },
    async ({ actor, id, body, meta }) => ({
      status: 200,
      body: await setProductActive(actor, id, body, meta),
    }),
  );
}

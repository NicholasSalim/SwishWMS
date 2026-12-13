import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { toggleActiveSchema } from "@/server/modules/products/product.schema";
import { setCategoryActive } from "@/server/modules/products/product.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: toggleActiveSchema },
    async ({ actor, id, body, meta }) => ({
      status: 200,
      body: await setCategoryActive(actor, id, body, meta),
    }),
  );
}

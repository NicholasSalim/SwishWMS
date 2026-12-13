import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { createUomConversionSchema } from "@/server/modules/products/product.schema";
import { addProductUomConversion } from "@/server/modules/products/product.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: createUomConversionSchema },
    async ({ actor, id, body, meta }) => ({
      status: 201,
      body: await addProductUomConversion(actor, id, body, meta),
    }),
  );
}

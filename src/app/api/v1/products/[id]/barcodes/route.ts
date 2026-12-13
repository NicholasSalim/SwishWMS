import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { createBarcodeSchema } from "@/server/modules/products/product.schema";
import { addProductBarcode } from "@/server/modules/products/product.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: createBarcodeSchema },
    async ({ actor, id, body, meta }) => ({
      status: 201,
      body: await addProductBarcode(actor, id, body, meta),
    }),
  );
}

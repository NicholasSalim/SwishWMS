import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { generateInternalBarcodeSchema } from "@/server/modules/products/product.schema";
import { generateInternalProductBarcode } from "@/server/modules/products/product.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: generateInternalBarcodeSchema },
    async ({ actor, id, body, meta }) => ({
      status: 201,
      body: await generateInternalProductBarcode(actor, id, body, meta),
    }),
  );
}

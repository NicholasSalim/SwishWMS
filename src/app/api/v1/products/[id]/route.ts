import {
  handleAuthGet,
  handleAuthMutation,
  parseRouteId,
  type IdRouteContext,
} from "@/server/http/route";
import { updateProductSchema } from "@/server/modules/products/product.schema";
import {
  getProductById,
  updateProduct,
} from "@/server/modules/products/product.service";

export async function GET(_request: Request, context: IdRouteContext) {
  return handleAuthGet(async (actor) => ({
    product: await getProductById(
      actor,
      parseRouteId((await context.params).id),
    ),
  }));
}

export async function PATCH(request: Request, context: IdRouteContext) {
  return handleAuthMutation(
    request,
    { context, schema: updateProductSchema },
    ({ actor, id, body, meta }) => updateProduct(actor, id, body, meta),
  );
}

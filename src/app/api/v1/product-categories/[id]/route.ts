import {
  handleAuthGet,
  handleAuthMutation,
  parseRouteId,
  type IdRouteContext,
} from "@/server/http/route";
import { updateCategorySchema } from "@/server/modules/products/product.schema";
import {
  getCategoryById,
  updateCategory,
} from "@/server/modules/products/product.service";

export async function GET(_request: Request, context: IdRouteContext) {
  return handleAuthGet(async (actor) => ({
    category: await getCategoryById(
      actor,
      parseRouteId((await context.params).id),
    ),
  }));
}

export async function PATCH(request: Request, context: IdRouteContext) {
  return handleAuthMutation(
    request,
    { context, schema: updateCategorySchema },
    ({ actor, id, body, meta }) => updateCategory(actor, id, body, meta),
  );
}

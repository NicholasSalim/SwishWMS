import {
  handleAuthGet,
  handleIdempotentPost,
  parseSearchParams,
} from "@/server/http/route";
import {
  createCategorySchema,
  listCategoriesQuerySchema,
} from "@/server/modules/products/product.schema";
import {
  createCategory,
  listCategories,
} from "@/server/modules/products/product.service";

export async function GET(request: Request) {
  return handleAuthGet((actor) =>
    listCategories(
      actor,
      parseSearchParams(request, listCategoriesQuerySchema, {
        fixedMessage: "Parameter pencarian kategori tidak valid.",
      }),
    ),
  );
}

export async function POST(request: Request) {
  return handleIdempotentPost(
    request,
    { schema: createCategorySchema },
    async ({ actor, body, meta }) => ({
      status: 201,
      body: await createCategory(actor, body, meta),
    }),
  );
}

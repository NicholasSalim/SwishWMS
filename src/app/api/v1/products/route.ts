import {
  handleAuthGet,
  handleIdempotentPost,
  parseSearchParams,
} from "@/server/http/route";
import {
  createProductSchema,
  listProductsQuerySchema,
} from "@/server/modules/products/product.schema";
import {
  createProduct,
  listProducts,
} from "@/server/modules/products/product.service";

export async function GET(request: Request) {
  return handleAuthGet((actor) =>
    listProducts(
      actor,
      parseSearchParams(request, listProductsQuerySchema, {
        fixedMessage: "Parameter pencarian produk tidak valid.",
      }),
    ),
  );
}

export async function POST(request: Request) {
  return handleIdempotentPost(
    request,
    { schema: createProductSchema },
    async ({ actor, body, meta }) => ({
      status: 201,
      body: await createProduct(actor, body, meta),
    }),
  );
}

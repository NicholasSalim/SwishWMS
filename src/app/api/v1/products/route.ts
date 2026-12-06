import { NextResponse } from "next/server";
import { validationError } from "@/lib/errors";
import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  requireSession,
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
  return handleApiRoute(async () => {
    const session = await requireSession();
    const url = new URL(request.url);
    const parsed = listProductsQuerySchema.safeParse({
      search: url.searchParams.get("search") ?? undefined,
      categoryId: url.searchParams.get("categoryId") ?? undefined,
      isActive: url.searchParams.get("isActive") ?? undefined,
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
    });
    if (!parsed.success) {
      throw validationError("Parameter pencarian produk tidak valid.");
    }
    const result = await listProducts(session.actor, parsed.data);
    return NextResponse.json(result, { status: 200 });
  });
}

export async function POST(request: Request) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const input = await parseJsonBody(request, createProductSchema);
    const meta = extractRequestMeta(request);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: input },
      async () => {
        const result = await createProduct(session.actor, input, meta);
        return { status: 201, body: result };
      },
    );
  });
}

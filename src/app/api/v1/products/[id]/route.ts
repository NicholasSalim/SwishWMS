import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { updateProductSchema } from "@/server/modules/products/product.schema";
import {
  getProductById,
  updateProduct,
} from "@/server/modules/products/product.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const id = parseRouteId((await context.params).id);
    const product = await getProductById(session.actor, id);
    return NextResponse.json({ product }, { status: 200 });
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const id = parseRouteId((await context.params).id);
    const input = await parseJsonBody(request, updateProductSchema);
    const meta = extractRequestMeta(request);
    const result = await updateProduct(session.actor, id, input, meta);
    return NextResponse.json(result, { status: 200 });
  });
}

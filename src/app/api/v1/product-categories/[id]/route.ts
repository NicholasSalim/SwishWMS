import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { updateCategorySchema } from "@/server/modules/products/product.schema";
import {
  getCategoryById,
  updateCategory,
} from "@/server/modules/products/product.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const id = parseRouteId((await context.params).id);
    const category = await getCategoryById(session.actor, id);
    return NextResponse.json({ category }, { status: 200 });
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
    const input = await parseJsonBody(request, updateCategorySchema);
    const meta = extractRequestMeta(request);
    const result = await updateCategory(session.actor, id, input, meta);
    return NextResponse.json(result, { status: 200 });
  });
}

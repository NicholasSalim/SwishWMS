import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { deleteProductUomConversion } from "@/server/modules/products/product.service";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; conversionId: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id, conversionId } = await context.params;
    const productId = parseRouteId(id);
    const parsedConversionId = parseRouteId(conversionId);
    const meta = extractRequestMeta(request);
    const result = await deleteProductUomConversion(
      session.actor,
      productId,
      parsedConversionId,
      meta,
    );
    return NextResponse.json(result, { status: 200 });
  });
}

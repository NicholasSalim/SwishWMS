import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { createUomConversionSchema } from "@/server/modules/products/product.schema";
import { addProductUomConversion } from "@/server/modules/products/product.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const productId = parseRouteId((await context.params).id);
    const input = await parseJsonBody(request, createUomConversionSchema);
    const meta = extractRequestMeta(request);
    const result = await addProductUomConversion(
      session.actor,
      productId,
      input,
      meta,
    );
    return NextResponse.json(result, { status: 201 });
  });
}

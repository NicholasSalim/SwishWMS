import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { generateInternalBarcodeSchema } from "@/server/modules/products/product.schema";
import { generateInternalProductBarcode } from "@/server/modules/products/product.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const productId = parseRouteId((await context.params).id);
    const input = await parseJsonBody(request, generateInternalBarcodeSchema);
    const meta = extractRequestMeta(request);
    const result = await generateInternalProductBarcode(
      session.actor,
      productId,
      input,
      meta,
    );
    return NextResponse.json(result, { status: 201 });
  });
}

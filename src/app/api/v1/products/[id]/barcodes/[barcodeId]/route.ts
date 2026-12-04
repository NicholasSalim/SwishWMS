import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { deleteProductBarcode } from "@/server/modules/products/product.service";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string; barcodeId: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id, barcodeId } = await context.params;
    const productId = parseRouteId(id);
    const parsedBarcodeId = parseRouteId(barcodeId);
    const meta = extractRequestMeta(request);
    const result = await deleteProductBarcode(
      session.actor,
      productId,
      parsedBarcodeId,
      meta,
    );
    return NextResponse.json(result, { status: 200 });
  });
}

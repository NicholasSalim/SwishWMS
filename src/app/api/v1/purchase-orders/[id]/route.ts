import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { updatePurchaseOrderSchema } from "@/server/modules/inbound/inbound.schema";
import {
  getPurchaseOrderById,
  updatePurchaseOrder,
} from "@/server/modules/inbound/po.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const { id } = await context.params;
    const purchaseOrder = await getPurchaseOrderById(
      session.actor,
      parseRouteId(id),
    );
    return NextResponse.json({ purchaseOrder });
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const body = await parseJsonBody(request, updatePurchaseOrderSchema);
    const updated = await updatePurchaseOrder(
      session.actor,
      parseRouteId(id),
      body,
      extractRequestMeta(request),
    );
    return NextResponse.json({ purchaseOrder: updated });
  });
}

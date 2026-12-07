import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { updateSalesOrderSchema } from "@/server/modules/outbound/outbound.schema";
import {
  getSalesOrderById,
  updateSalesOrder,
} from "@/server/modules/outbound/so.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const { id } = await context.params;
    const soId = parseRouteId(id);
    const salesOrder = await getSalesOrderById(session.actor, soId);
    return NextResponse.json({ salesOrder });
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
    const soId = parseRouteId(id);
    const body = await parseJsonBody(request, updateSalesOrderSchema);
    const updated = await updateSalesOrder(
      session.actor,
      soId,
      body,
      extractRequestMeta(request),
    );
    return NextResponse.json({ salesOrder: updated });
  });
}

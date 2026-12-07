import { NextResponse } from "next/server";
import {
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { getDeliveryOrderById } from "@/server/modules/outbound/delivery-order.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const { id } = await context.params;
    const deliveryOrder = await getDeliveryOrderById(
      session.actor,
      parseRouteId(id),
    );
    return NextResponse.json({ deliveryOrder });
  });
}

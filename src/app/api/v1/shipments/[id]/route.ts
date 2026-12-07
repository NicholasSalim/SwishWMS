import { NextResponse } from "next/server";
import {
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { getShipmentById } from "@/server/modules/outbound/shipment.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const { id } = await context.params;
    const shipment = await getShipmentById(session.actor, parseRouteId(id));
    return NextResponse.json({ shipment });
  });
}

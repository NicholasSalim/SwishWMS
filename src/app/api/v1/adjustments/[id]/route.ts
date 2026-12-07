import { NextResponse } from "next/server";
import {
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { getAdjustmentById } from "@/server/modules/inventory-control/adjustment.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const { id } = await context.params;
    const adjustment = await getAdjustmentById(session.actor, parseRouteId(id));
    return NextResponse.json({ adjustment });
  });
}

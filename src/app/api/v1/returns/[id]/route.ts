import { NextResponse } from "next/server";
import {
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { getReturnById } from "@/server/modules/inventory-control/return.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const { id } = await context.params;
    const returnOrder = await getReturnById(session.actor, parseRouteId(id));
    return NextResponse.json({ returnOrder });
  });
}

import { NextResponse } from "next/server";
import {
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { getPickingTaskById } from "@/server/modules/outbound/picking.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const { id } = await context.params;
    const pickingTask = await getPickingTaskById(session.actor, parseRouteId(id));
    return NextResponse.json({ pickingTask });
  });
}

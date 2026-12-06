import { NextResponse } from "next/server";
import {
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { getPutawayTaskById } from "@/server/modules/inbound/putaway.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const { id } = await context.params;
    const task = await getPutawayTaskById(session.actor, parseRouteId(id));
    return NextResponse.json({ task });
  });
}

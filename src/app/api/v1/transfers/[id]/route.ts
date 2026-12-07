import { NextResponse } from "next/server";
import {
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { getTransferById } from "@/server/modules/inventory-control/transfer.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const { id } = await context.params;
    const transfer = await getTransferById(session.actor, parseRouteId(id));
    return NextResponse.json({ transfer });
  });
}

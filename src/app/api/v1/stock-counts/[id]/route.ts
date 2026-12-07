import { NextResponse } from "next/server";
import {
  handleApiRoute,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { getStockCountById } from "@/server/modules/inventory-control/stock-count.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const { id } = await context.params;
    const stockCount = await getStockCountById(session.actor, parseRouteId(id));
    return NextResponse.json({ stockCount });
  });
}

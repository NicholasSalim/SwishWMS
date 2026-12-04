import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { toggleActiveSchema } from "@/server/modules/warehouses/warehouse.schema";
import { setWarehouseActive } from "@/server/modules/warehouses/warehouse.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const id = parseRouteId((await context.params).id);
    const input = await parseJsonBody(request, toggleActiveSchema);
    const meta = extractRequestMeta(request);
    const result = await setWarehouseActive(session.actor, id, input, meta);
    return NextResponse.json(result, { status: 200 });
  });
}

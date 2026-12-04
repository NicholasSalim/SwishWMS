import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { updateWarehouseSchema } from "@/server/modules/warehouses/warehouse.schema";
import {
  getWarehouseById,
  updateWarehouse,
} from "@/server/modules/warehouses/warehouse.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const id = parseRouteId((await context.params).id);
    const warehouse = await getWarehouseById(session.actor, id);
    return NextResponse.json({ warehouse }, { status: 200 });
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const id = parseRouteId((await context.params).id);
    const input = await parseJsonBody(request, updateWarehouseSchema);
    const meta = extractRequestMeta(request);
    const result = await updateWarehouse(session.actor, id, input, meta);
    return NextResponse.json(result, { status: 200 });
  });
}

import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  localizedJson,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { updateLocationSchema } from "@/server/modules/warehouses/warehouse.schema";
import {
  getLocationById,
  updateLocation,
} from "@/server/modules/warehouses/warehouse.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string; locationId: string }> },
) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const { id, locationId } = await context.params;
    const warehouseId = parseRouteId(id);
    const parsedLocationId = parseRouteId(locationId);
    const location = await getLocationById(
      session.actor,
      warehouseId,
      parsedLocationId,
    );
    return NextResponse.json({ location }, { status: 200 });
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string; locationId: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id, locationId } = await context.params;
    const warehouseId = parseRouteId(id);
    const parsedLocationId = parseRouteId(locationId);
    const input = await parseJsonBody(request, updateLocationSchema);
    const meta = extractRequestMeta(request);
    const result = await updateLocation(
      session.actor,
      warehouseId,
      parsedLocationId,
      input,
      meta,
    );
    return localizedJson(result, { status: 200 });
  });
}

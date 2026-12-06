import { NextResponse } from "next/server";
import { validationError } from "@/lib/errors";
import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import {
  createLocationSchema,
  listLocationsQuerySchema,
} from "@/server/modules/warehouses/warehouse.schema";
import {
  createLocation,
  listLocations,
} from "@/server/modules/warehouses/warehouse.service";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const warehouseId = parseRouteId((await context.params).id);
    const url = new URL(request.url);
    const parsed = listLocationsQuerySchema.safeParse({
      search: url.searchParams.get("search") ?? undefined,
      level: url.searchParams.get("level") ?? undefined,
      type: url.searchParams.get("type") ?? undefined,
      isActive: url.searchParams.get("isActive") ?? undefined,
      parentId: url.searchParams.get("parentId") ?? undefined,
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
    });
    if (!parsed.success) {
      throw validationError("Parameter pencarian lokasi tidak valid.");
    }

    const result = await listLocations(session.actor, warehouseId, parsed.data);
    return NextResponse.json(result, { status: 200 });
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const warehouseId = parseRouteId((await context.params).id);
    const input = await parseJsonBody(request, createLocationSchema);
    const meta = extractRequestMeta(request);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: input },
      async () => {
        const result = await createLocation(
          session.actor,
          warehouseId,
          input,
          meta,
        );
        return { status: 201, body: result };
      },
    );
  });
}

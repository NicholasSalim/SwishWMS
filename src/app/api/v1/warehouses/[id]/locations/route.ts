import {
  handleAuthGet,
  handleIdempotentPost,
  parseRouteId,
  parseSearchParams,
  type IdRouteContext,
} from "@/server/http/route";
import {
  createLocationSchema,
  listLocationsQuerySchema,
} from "@/server/modules/warehouses/warehouse.schema";
import {
  createLocation,
  listLocations,
} from "@/server/modules/warehouses/warehouse.service";

export async function GET(request: Request, context: IdRouteContext) {
  return handleAuthGet(async (actor) => {
    const warehouseId = parseRouteId((await context.params).id);
    const query = parseSearchParams(request, listLocationsQuerySchema, {
      fixedMessage: "Parameter pencarian lokasi tidak valid.",
    });
    return listLocations(actor, warehouseId, query);
  });
}

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(
    request,
    { context, schema: createLocationSchema },
    async ({ actor, id, body, meta }) => ({
      status: 201,
      body: await createLocation(actor, id, body, meta),
    }),
  );
}

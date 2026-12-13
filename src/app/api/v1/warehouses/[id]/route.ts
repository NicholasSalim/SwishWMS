import {
  handleAuthGet,
  handleAuthMutation,
  parseRouteId,
  type IdRouteContext,
} from "@/server/http/route";
import { updateWarehouseSchema } from "@/server/modules/warehouses/warehouse.schema";
import {
  getWarehouseById,
  updateWarehouse,
} from "@/server/modules/warehouses/warehouse.service";

export async function GET(_request: Request, context: IdRouteContext) {
  return handleAuthGet(async (actor) => ({
    warehouse: await getWarehouseById(
      actor,
      parseRouteId((await context.params).id),
    ),
  }));
}

export async function PATCH(request: Request, context: IdRouteContext) {
  return handleAuthMutation(
    request,
    { context, schema: updateWarehouseSchema },
    ({ actor, id, body, meta }) => updateWarehouse(actor, id, body, meta),
  );
}

import {
  handleAuthGet,
  parseRouteId,
  type IdRouteContext,
} from "@/server/http/route";
import { getAdjustmentById } from "@/server/modules/inventory-control/adjustment.service";

export async function GET(_request: Request, context: IdRouteContext) {
  return handleAuthGet(async (actor) => ({
    adjustment: await getAdjustmentById(
      actor,
      parseRouteId((await context.params).id),
    ),
  }));
}

import {
  handleAuthGet,
  parseRouteId,
  type IdRouteContext,
} from "@/server/http/route";
import { getReturnById } from "@/server/modules/inventory-control/return.service";

export async function GET(_request: Request, context: IdRouteContext) {
  return handleAuthGet(async (actor) => ({
    returnOrder: await getReturnById(
      actor,
      parseRouteId((await context.params).id),
    ),
  }));
}

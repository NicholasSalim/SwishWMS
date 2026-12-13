import {
  handleAuthGet,
  parseRouteId,
  type IdRouteContext,
} from "@/server/http/route";
import { getPickingTaskById } from "@/server/modules/outbound/picking.service";

export async function GET(_request: Request, context: IdRouteContext) {
  return handleAuthGet(async (actor) => ({
    pickingTask: await getPickingTaskById(
      actor,
      parseRouteId((await context.params).id),
    ),
  }));
}

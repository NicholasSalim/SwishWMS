import {
  handleAuthGet,
  parseRouteId,
  type IdRouteContext,
} from "@/server/http/route";
import { getPutawayTaskById } from "@/server/modules/inbound/putaway.service";

export async function GET(_request: Request, context: IdRouteContext) {
  return handleAuthGet(async (actor) => ({
    task: await getPutawayTaskById(
      actor,
      parseRouteId((await context.params).id),
    ),
  }));
}

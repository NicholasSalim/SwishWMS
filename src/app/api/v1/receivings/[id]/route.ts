import {
  handleAuthGet,
  parseRouteId,
  type IdRouteContext,
} from "@/server/http/route";
import { getReceivingById } from "@/server/modules/inbound/receiving.service";

export async function GET(_request: Request, context: IdRouteContext) {
  return handleAuthGet(async (actor) => ({
    receiving: await getReceivingById(
      actor,
      parseRouteId((await context.params).id),
    ),
  }));
}

import {
  handleAuthGet,
  parseRouteId,
  type IdRouteContext,
} from "@/server/http/route";
import { getTransferById } from "@/server/modules/inventory-control/transfer.service";

export async function GET(_request: Request, context: IdRouteContext) {
  return handleAuthGet(async (actor) => ({
    transfer: await getTransferById(
      actor,
      parseRouteId((await context.params).id),
    ),
  }));
}

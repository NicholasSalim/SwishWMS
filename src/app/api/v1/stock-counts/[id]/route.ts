import {
  handleAuthGet,
  parseRouteId,
  type IdRouteContext,
} from "@/server/http/route";
import { getStockCountById } from "@/server/modules/inventory-control/stock-count.service";

export async function GET(_request: Request, context: IdRouteContext) {
  return handleAuthGet(async (actor) => ({
    stockCount: await getStockCountById(
      actor,
      parseRouteId((await context.params).id),
    ),
  }));
}

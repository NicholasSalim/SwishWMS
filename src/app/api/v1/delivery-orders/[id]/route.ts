import {
  handleAuthGet,
  parseRouteId,
  type IdRouteContext,
} from "@/server/http/route";
import { getDeliveryOrderById } from "@/server/modules/outbound/delivery-order.service";

export async function GET(_request: Request, context: IdRouteContext) {
  return handleAuthGet(async (actor) => ({
    deliveryOrder: await getDeliveryOrderById(
      actor,
      parseRouteId((await context.params).id),
    ),
  }));
}

import {
  handleAuthGet,
  parseRouteId,
  type IdRouteContext,
} from "@/server/http/route";
import { getShipmentById } from "@/server/modules/outbound/shipment.service";

export async function GET(_request: Request, context: IdRouteContext) {
  return handleAuthGet(async (actor) => ({
    shipment: await getShipmentById(
      actor,
      parseRouteId((await context.params).id),
    ),
  }));
}

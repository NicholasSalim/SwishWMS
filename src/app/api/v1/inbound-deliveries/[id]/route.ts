import {
  handleAuthGet,
  handleAuthMutation,
  parseRouteId,
  type IdRouteContext,
} from "@/server/http/route";
import { updateInboundDeliverySchema } from "@/server/modules/inbound/inbound.schema";
import {
  getInboundDeliveryById,
  updateInboundDelivery,
} from "@/server/modules/inbound/delivery.service";

export async function GET(_request: Request, context: IdRouteContext) {
  return handleAuthGet(async (actor) => ({
    delivery: await getInboundDeliveryById(
      actor,
      parseRouteId((await context.params).id),
    ),
  }));
}

export async function PATCH(request: Request, context: IdRouteContext) {
  return handleAuthMutation(
    request,
    { context, schema: updateInboundDeliverySchema },
    async ({ actor, id, body, meta }) => ({
      delivery: await updateInboundDelivery(actor, id, body, meta),
    }),
  );
}

import {
  handleAuthGet,
  handleAuthMutation,
  parseRouteId,
  type IdRouteContext,
} from "@/server/http/route";
import { updatePurchaseOrderSchema } from "@/server/modules/inbound/inbound.schema";
import {
  getPurchaseOrderById,
  updatePurchaseOrder,
} from "@/server/modules/inbound/po.service";

export async function GET(_request: Request, context: IdRouteContext) {
  return handleAuthGet(async (actor) => ({
    purchaseOrder: await getPurchaseOrderById(
      actor,
      parseRouteId((await context.params).id),
    ),
  }));
}

export async function PATCH(request: Request, context: IdRouteContext) {
  return handleAuthMutation(
    request,
    { context, schema: updatePurchaseOrderSchema },
    async ({ actor, id, body, meta }) => ({
      purchaseOrder: await updatePurchaseOrder(actor, id, body, meta),
    }),
  );
}

import {
  handleAuthGet,
  handleAuthMutation,
  parseRouteId,
  type IdRouteContext,
} from "@/server/http/route";
import { updateSalesOrderSchema } from "@/server/modules/outbound/outbound.schema";
import {
  getSalesOrderById,
  updateSalesOrder,
} from "@/server/modules/outbound/so.service";

export async function GET(_request: Request, context: IdRouteContext) {
  return handleAuthGet(async (actor) => ({
    salesOrder: await getSalesOrderById(
      actor,
      parseRouteId((await context.params).id),
    ),
  }));
}

export async function PATCH(request: Request, context: IdRouteContext) {
  return handleAuthMutation(
    request,
    { context, schema: updateSalesOrderSchema },
    async ({ actor, id, body, meta }) => ({
      salesOrder: await updateSalesOrder(actor, id, body, meta),
    }),
  );
}

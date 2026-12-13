import {
  handleAuthGet,
  handleAuthMutation,
  parseRouteId,
  type IdRouteContext,
} from "@/server/http/route";
import { updatePartnerSchema } from "@/server/modules/partners/partner.schema";
import {
  getPartnerById,
  updatePartner,
} from "@/server/modules/partners/partner.service";

export async function GET(_request: Request, context: IdRouteContext) {
  return handleAuthGet(async (actor) => ({
    supplier: await getPartnerById(
      actor,
      "supplier",
      parseRouteId((await context.params).id),
    ),
  }));
}

export async function PATCH(request: Request, context: IdRouteContext) {
  return handleAuthMutation(
    request,
    { context, schema: updatePartnerSchema },
    ({ actor, id, body, meta }) =>
      updatePartner(actor, "supplier", id, body, meta),
  );
}

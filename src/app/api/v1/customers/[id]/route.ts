import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { updatePartnerSchema } from "@/server/modules/partners/partner.schema";
import {
  getPartnerById,
  updatePartner,
} from "@/server/modules/partners/partner.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const id = parseRouteId((await context.params).id);
    const customer = await getPartnerById(session.actor, "customer", id);
    return NextResponse.json({ customer }, { status: 200 });
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const id = parseRouteId((await context.params).id);
    const input = await parseJsonBody(request, updatePartnerSchema);
    const meta = extractRequestMeta(request);
    const result = await updatePartner(
      session.actor,
      "customer",
      id,
      input,
      meta,
    );
    return NextResponse.json(result, { status: 200 });
  });
}

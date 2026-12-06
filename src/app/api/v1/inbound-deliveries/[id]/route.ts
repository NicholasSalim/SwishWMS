import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { updateInboundDeliverySchema } from "@/server/modules/inbound/inbound.schema";
import {
  getInboundDeliveryById,
  updateInboundDelivery,
} from "@/server/modules/inbound/delivery.service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const { id } = await context.params;
    const delivery = await getInboundDeliveryById(
      session.actor,
      parseRouteId(id),
    );
    return NextResponse.json({ delivery });
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const body = await parseJsonBody(request, updateInboundDeliverySchema);
    const updated = await updateInboundDelivery(
      session.actor,
      parseRouteId(id),
      body,
      extractRequestMeta(request),
    );
    return NextResponse.json({ delivery: updated });
  });
}

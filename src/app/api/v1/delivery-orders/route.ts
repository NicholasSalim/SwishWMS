import { NextResponse } from "next/server";
import { validationError } from "@/lib/errors";
import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  requireSession,
} from "@/server/http/route";
import {
  createDeliveryOrderSchema,
  listDeliveryOrdersQuerySchema,
} from "@/server/modules/outbound/outbound.schema";
import {
  createDeliveryOrder,
  listDeliveryOrders,
} from "@/server/modules/outbound/delivery-order.service";

export async function GET(request: Request) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const url = new URL(request.url);
    const rawParams: Record<string, string> = {};
    for (const [k, v] of url.searchParams.entries()) {
      if (v.trim() !== "") rawParams[k] = v;
    }

    const parsed = listDeliveryOrdersQuerySchema.safeParse(rawParams);
    if (!parsed.success) {
      throw validationError(
        parsed.error.issues[0]?.message ?? "Parameter pencarian tidak valid.",
      );
    }

    const result = await listDeliveryOrders(session.actor, parsed.data);
    return NextResponse.json(result);
  });
}

export async function POST(request: Request) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const body = await parseJsonBody(request, createDeliveryOrderSchema);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: body },
      async () => {
        const created = await createDeliveryOrder(
          session.actor,
          body,
          extractRequestMeta(request),
        );
        return { status: 201, body: { deliveryOrder: created } };
      },
    );
  });
}

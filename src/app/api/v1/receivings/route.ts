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
  createReceivingSchema,
  listReceivingsQuerySchema,
} from "@/server/modules/inbound/receiving.schema";
import {
  createReceiving,
  listReceivings,
} from "@/server/modules/inbound/receiving.service";

export async function GET(request: Request) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const url = new URL(request.url);
    const rawParams: Record<string, string> = {};
    for (const [k, v] of url.searchParams.entries()) {
      if (v.trim() !== "") rawParams[k] = v;
    }
    const parsed = listReceivingsQuerySchema.safeParse(rawParams);
    if (!parsed.success) {
      throw validationError(
        parsed.error.issues[0]?.message ?? "Parameter pencarian tidak valid.",
      );
    }
    const result = await listReceivings(session.actor, parsed.data);
    return NextResponse.json(result);
  });
}

export async function POST(request: Request) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const body = await parseJsonBody(request, createReceivingSchema);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: body },
      async () => {
        const created = await createReceiving(
          session.actor,
          body,
          extractRequestMeta(request),
        );
        return { status: 201, body: { receiving: created } };
      },
    );
  });
}

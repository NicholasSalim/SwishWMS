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
  createStockCountSchema,
  listStockCountsQuerySchema,
} from "@/server/modules/inventory-control/inventory-control.schema";
import {
  createStockCount,
  listStockCounts,
} from "@/server/modules/inventory-control/stock-count.service";

export async function GET(request: Request) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const url = new URL(request.url);
    const rawParams: Record<string, string> = {};
    for (const [k, v] of url.searchParams.entries()) {
      if (v.trim() !== "") rawParams[k] = v;
    }
    const parsed = listStockCountsQuerySchema.safeParse(rawParams);
    if (!parsed.success) {
      throw validationError(
        parsed.error.issues[0]?.message ?? "Parameter pencarian tidak valid.",
      );
    }
    const result = await listStockCounts(session.actor, parsed.data);
    return NextResponse.json(result);
  });
}

export async function POST(request: Request) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const body = await parseJsonBody(request, createStockCountSchema);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: body },
      async () => {
        const created = await createStockCount(
          session.actor,
          body,
          extractRequestMeta(request),
        );
        return { status: 201, body: { stockCount: created } };
      },
    );
  });
}

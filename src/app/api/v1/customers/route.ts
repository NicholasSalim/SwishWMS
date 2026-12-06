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
  createPartnerSchema,
  listPartnersQuerySchema,
} from "@/server/modules/partners/partner.schema";
import {
  createPartner,
  listPartners,
} from "@/server/modules/partners/partner.service";

export async function GET(request: Request) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const url = new URL(request.url);
    const parsed = listPartnersQuerySchema.safeParse({
      search: url.searchParams.get("search") ?? undefined,
      isActive: url.searchParams.get("isActive") ?? undefined,
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
    });
    if (!parsed.success) {
      throw validationError("Parameter pencarian pelanggan tidak valid.");
    }
    const result = await listPartners(session.actor, "customer", parsed.data);
    return NextResponse.json(
      { customers: result.items, pagination: result.pagination },
      { status: 200 },
    );
  });
}

export async function POST(request: Request) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const input = await parseJsonBody(request, createPartnerSchema);
    const meta = extractRequestMeta(request);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: input },
      async () => {
        const result = await createPartner(
          session.actor,
          "customer",
          input,
          meta,
        );
        return {
          status: 201,
          body: { customer: result.item, message: result.message },
        };
      },
    );
  });
}

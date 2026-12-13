import {
  handleAuthGet,
  handleIdempotentPost,
  parseSearchParams,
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
  return handleAuthGet(async (actor) => {
    const query = parseSearchParams(request, listPartnersQuerySchema, {
      fixedMessage: "Parameter pencarian pelanggan tidak valid.",
    });
    const result = await listPartners(actor, "customer", query);
    return { customers: result.items, pagination: result.pagination };
  });
}

export async function POST(request: Request) {
  return handleIdempotentPost(
    request,
    { schema: createPartnerSchema },
    async ({ actor, body, meta }) => {
      const result = await createPartner(actor, "customer", body, meta);
      return {
        status: 201,
        body: { customer: result.item, message: result.message },
      };
    },
  );
}

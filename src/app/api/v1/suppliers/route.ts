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
      fixedMessage: "Parameter pencarian pemasok tidak valid.",
    });
    const result = await listPartners(actor, "supplier", query);
    return { suppliers: result.items, pagination: result.pagination };
  });
}

export async function POST(request: Request) {
  return handleIdempotentPost(
    request,
    { schema: createPartnerSchema },
    async ({ actor, body, meta }) => {
      const result = await createPartner(actor, "supplier", body, meta);
      return {
        status: 201,
        body: { supplier: result.item, message: result.message },
      };
    },
  );
}

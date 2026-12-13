import {
  handleAuthGet,
  handleIdempotentPost,
  parseSearchParams,
} from "@/server/http/route";
import {
  createDiscrepancySchema,
  listDiscrepanciesQuerySchema,
} from "@/server/modules/inbound/receiving.schema";
import {
  createDiscrepancy,
  listDiscrepancies,
} from "@/server/modules/inbound/receiving.service";

export async function GET(request: Request) {
  return handleAuthGet((actor) =>
    listDiscrepancies(
      actor,
      parseSearchParams(request, listDiscrepanciesQuerySchema),
    ),
  );
}

export async function POST(request: Request) {
  return handleIdempotentPost(
    request,
    { schema: createDiscrepancySchema },
    async ({ actor, body, meta }) => ({
      status: 201,
      body: { discrepancy: await createDiscrepancy(actor, body, meta) },
    }),
  );
}

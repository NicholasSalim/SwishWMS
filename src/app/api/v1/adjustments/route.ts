import {
  handleAuthGet,
  handleIdempotentPost,
  parseSearchParams,
} from "@/server/http/route";
import {
  createAdjustmentSchema,
  listAdjustmentsQuerySchema,
} from "@/server/modules/inventory-control/inventory-control.schema";
import {
  createAdjustment,
  listAdjustments,
} from "@/server/modules/inventory-control/adjustment.service";

export async function GET(request: Request) {
  return handleAuthGet((actor) =>
    listAdjustments(actor, parseSearchParams(request, listAdjustmentsQuerySchema)),
  );
}

export async function POST(request: Request) {
  return handleIdempotentPost(
    request,
    { schema: createAdjustmentSchema },
    async ({ actor, body, meta }) => ({
      status: 201,
      body: { adjustment: await createAdjustment(actor, body, meta) },
    }),
  );
}

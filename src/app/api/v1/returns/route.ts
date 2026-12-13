import {
  handleAuthGet,
  handleIdempotentPost,
  parseSearchParams,
} from "@/server/http/route";
import {
  createReturnSchema,
  listReturnsQuerySchema,
} from "@/server/modules/inventory-control/inventory-control.schema";
import {
  createReturn,
  listReturns,
} from "@/server/modules/inventory-control/return.service";

export async function GET(request: Request) {
  return handleAuthGet((actor) =>
    listReturns(actor, parseSearchParams(request, listReturnsQuerySchema)),
  );
}

export async function POST(request: Request) {
  return handleIdempotentPost(
    request,
    { schema: createReturnSchema },
    async ({ actor, body, meta }) => ({
      status: 201,
      body: { returnOrder: await createReturn(actor, body, meta) },
    }),
  );
}

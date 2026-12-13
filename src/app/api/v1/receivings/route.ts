import {
  handleAuthGet,
  handleIdempotentPost,
  parseSearchParams,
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
  return handleAuthGet((actor) =>
    listReceivings(actor, parseSearchParams(request, listReceivingsQuerySchema)),
  );
}

export async function POST(request: Request) {
  return handleIdempotentPost(
    request,
    { schema: createReceivingSchema },
    async ({ actor, body, meta }) => ({
      status: 201,
      body: { receiving: await createReceiving(actor, body, meta) },
    }),
  );
}

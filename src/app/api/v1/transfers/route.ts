import {
  handleAuthGet,
  handleIdempotentPost,
  parseSearchParams,
} from "@/server/http/route";
import {
  createTransferSchema,
  listTransfersQuerySchema,
} from "@/server/modules/inventory-control/inventory-control.schema";
import {
  createTransfer,
  listTransfers,
} from "@/server/modules/inventory-control/transfer.service";

export async function GET(request: Request) {
  return handleAuthGet((actor) =>
    listTransfers(actor, parseSearchParams(request, listTransfersQuerySchema)),
  );
}

export async function POST(request: Request) {
  return handleIdempotentPost(
    request,
    { schema: createTransferSchema },
    async ({ actor, body, meta }) => ({
      status: 201,
      body: { transfer: await createTransfer(actor, body, meta) },
    }),
  );
}

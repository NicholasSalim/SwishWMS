import { handleIdempotentPost, type IdRouteContext } from "@/server/http/route";
import { confirmTransfer } from "@/server/modules/inventory-control/transfer.service";

export async function POST(request: Request, context: IdRouteContext) {
  return handleIdempotentPost(request, { context }, async ({ actor, id, meta }) => ({
    status: 200,
    body: { transfer: await confirmTransfer(actor, id, meta) },
  }));
}

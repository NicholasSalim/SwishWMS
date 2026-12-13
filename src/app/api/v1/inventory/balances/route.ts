import { handleAuthGet, parseSearchParams } from "@/server/http/route";
import { listBalancesQuerySchema } from "@/server/modules/inventory/inventory.schema";
import { listInventoryBalances } from "@/server/modules/inventory/inventory.service";

export async function GET(request: Request) {
  return handleAuthGet((actor) =>
    listInventoryBalances(
      actor,
      parseSearchParams(request, listBalancesQuerySchema),
    ),
  );
}

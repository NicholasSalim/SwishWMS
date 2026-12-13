import { handleAuthGet, parseSearchParams } from "@/server/http/route";
import { listMovementsQuerySchema } from "@/server/modules/inventory/inventory.schema";
import { listInventoryMovements } from "@/server/modules/inventory/inventory.service";

export async function GET(request: Request) {
  return handleAuthGet((actor) =>
    listInventoryMovements(
      actor,
      parseSearchParams(request, listMovementsQuerySchema),
    ),
  );
}

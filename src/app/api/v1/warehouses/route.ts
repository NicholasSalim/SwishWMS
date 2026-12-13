import {
  handleAuthGet,
  handleIdempotentPost,
  parseSearchParams,
} from "@/server/http/route";
import {
  createWarehouseSchema,
  listWarehousesQuerySchema,
} from "@/server/modules/warehouses/warehouse.schema";
import {
  createWarehouse,
  listWarehouses,
} from "@/server/modules/warehouses/warehouse.service";

export async function GET(request: Request) {
  return handleAuthGet((actor) =>
    listWarehouses(
      actor,
      parseSearchParams(request, listWarehousesQuerySchema, {
        fixedMessage: "Parameter pencarian gudang tidak valid.",
      }),
    ),
  );
}

export async function POST(request: Request) {
  return handleIdempotentPost(
    request,
    { schema: createWarehouseSchema },
    async ({ actor, body, meta }) => ({
      status: 201,
      body: await createWarehouse(actor, body, meta),
    }),
  );
}

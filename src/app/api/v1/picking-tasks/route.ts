import { handleAuthGet, parseSearchParams } from "@/server/http/route";
import { listPickingTasksQuerySchema } from "@/server/modules/outbound/outbound.schema";
import { listPickingTasks } from "@/server/modules/outbound/picking.service";

export async function GET(request: Request) {
  return handleAuthGet((actor) =>
    listPickingTasks(
      actor,
      parseSearchParams(request, listPickingTasksQuerySchema),
    ),
  );
}

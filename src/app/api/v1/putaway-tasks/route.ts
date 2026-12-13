import { handleAuthGet, parseSearchParams } from "@/server/http/route";
import { listPutawayTasksQuerySchema } from "@/server/modules/inbound/putaway.schema";
import { listPutawayTasks } from "@/server/modules/inbound/putaway.service";

export async function GET(request: Request) {
  return handleAuthGet((actor) =>
    listPutawayTasks(
      actor,
      parseSearchParams(request, listPutawayTasksQuerySchema),
    ),
  );
}

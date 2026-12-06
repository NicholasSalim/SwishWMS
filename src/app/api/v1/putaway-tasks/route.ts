import { NextResponse } from "next/server";
import { validationError } from "@/lib/errors";
import { handleApiRoute, requireSession } from "@/server/http/route";
import { listPutawayTasksQuerySchema } from "@/server/modules/inbound/putaway.schema";
import { listPutawayTasks } from "@/server/modules/inbound/putaway.service";

export async function GET(request: Request) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const url = new URL(request.url);
    const rawParams: Record<string, string> = {};
    for (const [k, v] of url.searchParams.entries()) {
      if (v.trim() !== "") rawParams[k] = v;
    }
    const parsed = listPutawayTasksQuerySchema.safeParse(rawParams);
    if (!parsed.success) {
      throw validationError(
        parsed.error.issues[0]?.message ?? "Parameter pencarian tidak valid.",
      );
    }
    const result = await listPutawayTasks(session.actor, parsed.data);
    return NextResponse.json(result);
  });
}

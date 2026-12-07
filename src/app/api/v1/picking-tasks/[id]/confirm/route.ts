import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { confirmPickingTaskSchema } from "@/server/modules/outbound/outbound.schema";
import { confirmPickingTask } from "@/server/modules/outbound/picking.service";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const { id } = await context.params;
    const taskId = parseRouteId(id);
    const body = await parseJsonBody(request, confirmPickingTaskSchema);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: { id: taskId, ...body } },
      async () => {
        const result = await confirmPickingTask(
          session.actor,
          taskId,
          body,
          extractRequestMeta(request),
        );
        return { status: 200, body: result };
      },
    );
  });
}

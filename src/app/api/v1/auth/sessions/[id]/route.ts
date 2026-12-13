import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  localizedJson,
  parseRouteId,
  requireSession,
} from "@/server/http/route";
import { revokeOwnSessionById } from "@/server/modules/auth/session-management.service";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const id = parseRouteId((await context.params).id);
    const meta = extractRequestMeta(request);
    const result = await revokeOwnSessionById(
      session.actor,
      session.sessionId,
      id,
      meta,
    );
    return localizedJson(result, { status: 200 });
  });
}

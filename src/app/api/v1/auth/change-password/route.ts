import { unauthorizedError } from "@/lib/errors";
import { localizeResponseMessage } from "@/i18n/server-en";
import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  getCurrentSession,
  getRequestLocale,
  handleApiRoute,
  parseJsonBody,
} from "@/server/http/route";
import { changePasswordSchema } from "@/server/modules/auth/auth.schema";
import { changeOwnPassword } from "@/server/modules/auth/auth.service";

export async function POST(request: Request) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await getCurrentSession();
    if (!session) {
      throw unauthorizedError();
    }

    const input = await parseJsonBody(request, changePasswordSchema);
    const meta = extractRequestMeta(request);
    const locale = await getRequestLocale();
    return withIdempotency(
      {
        request,
        actorId: session.actor.userId,
        action: "POST:/api/v1/auth/change-password",
        requestPayload: {
          currentPasswordLength: input.currentPassword.length,
          newPasswordLength: input.newPassword.length,
        },
      },
      async () => ({
        status: 200,
        body: localizeResponseMessage(
          await changeOwnPassword(
            session.actor,
            session.sessionId,
            input,
            meta,
          ),
          locale,
        ),
      }),
    );
  });
}

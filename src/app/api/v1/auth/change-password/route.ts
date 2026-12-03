import { NextResponse } from "next/server";
import { unauthorizedError } from "@/lib/errors";
import {
  assertSameOrigin,
  extractRequestMeta,
  getCurrentSession,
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
    const result = await changeOwnPassword(
      session.actor,
      session.sessionId,
      input,
      meta,
    );
    return NextResponse.json(result, { status: 200 });
  });
}

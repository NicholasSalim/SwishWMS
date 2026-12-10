import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  setSessionCookie,
} from "@/server/http/route";
import { loginSchema } from "@/server/modules/auth/auth.schema";
import { loginWithPassword } from "@/server/modules/auth/auth.service";

export async function POST(request: Request) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const input = await parseJsonBody(request, loginSchema);
    const meta = extractRequestMeta(request);
    const result = await loginWithPassword(input, meta);

    await setSessionCookie(result.rawToken, result.expiresAt);

    return NextResponse.json(
      {
        user: result.user,
        expiresAt: result.expiresAt.toISOString(),
      },
      { status: 200 },
    );
  });
}

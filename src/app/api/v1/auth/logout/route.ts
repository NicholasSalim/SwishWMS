import { NextResponse } from "next/server";
import {
  assertSameOrigin,
  clearSessionCookie,
  extractRequestMeta,
  getCurrentSession,
  handleApiRoute,
} from "@/server/http/route";
import { logoutSession } from "@/server/modules/auth/auth.service";

export async function POST(request: Request) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await getCurrentSession();
    if (session) {
      const meta = extractRequestMeta(request);
      await logoutSession(session.sessionId, session.actor.userId, meta);
    }

    await clearSessionCookie();
    return NextResponse.json({ message: "Berhasil keluar." }, { status: 200 });
  });
}

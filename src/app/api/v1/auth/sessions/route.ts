import { NextResponse } from "next/server";
import { handleApiRoute, requireSession } from "@/server/http/route";
import { listOwnActiveSessions } from "@/server/modules/auth/session-management.service";

export async function GET() {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const sessions = await listOwnActiveSessions(
      session.actor,
      session.sessionId,
    );
    return NextResponse.json({ sessions }, { status: 200 });
  });
}

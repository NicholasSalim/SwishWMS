import { NextResponse } from "next/server";
import { unauthorizedError } from "@/lib/errors";
import { getCurrentSession, handleApiRoute } from "@/server/http/route";

export async function GET() {
  return handleApiRoute(async () => {
    const session = await getCurrentSession();
    if (!session) {
      throw unauthorizedError();
    }

    return NextResponse.json(
      {
        user: {
          id: session.actor.userId,
          employeeCode: session.actor.employeeCode,
          email: session.actor.email,
          fullName: session.actor.fullName,
          mustChangePassword: session.actor.mustChangePassword,
          roles: session.actor.roles,
          permissions: Array.from(session.actor.permissions),
          warehouseIds: Array.from(session.actor.warehouseIds),
        },
        expiresAt: session.expiresAt.toISOString(),
      },
      { status: 200 },
    );
  });
}


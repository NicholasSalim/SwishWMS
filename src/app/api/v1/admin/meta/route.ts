import { NextResponse } from "next/server";
import { handleApiRoute, requireSession } from "@/server/http/route";
import { listRolesAndWarehouses } from "@/server/modules/employees/employee.service";

export async function GET() {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const data = await listRolesAndWarehouses(session.actor);
    return NextResponse.json(data, { status: 200 });
  });
}

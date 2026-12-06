import { NextResponse } from "next/server";
import { validationError } from "@/lib/errors";
import { withIdempotency } from "@/server/http/idempotency";
import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  parseJsonBody,
  requireSession,
} from "@/server/http/route";
import {
  createEmployeeSchema,
  listEmployeesQuerySchema,
} from "@/server/modules/employees/employee.schema";
import {
  createEmployee,
  listEmployees,
} from "@/server/modules/employees/employee.service";

export async function GET(request: Request) {
  return handleApiRoute(async () => {
    const session = await requireSession();
    const url = new URL(request.url);
    const parsed = listEmployeesQuerySchema.safeParse({
      search: url.searchParams.get("search") ?? undefined,
      status: url.searchParams.get("status") ?? undefined,
      page: url.searchParams.get("page") ?? undefined,
      pageSize: url.searchParams.get("pageSize") ?? undefined,
    });
    if (!parsed.success) {
      throw validationError("Parameter pencarian tidak valid.");
    }

    const result = await listEmployees(session.actor, parsed.data);
    return NextResponse.json(result, { status: 200 });
  });
}

export async function POST(request: Request) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const session = await requireSession();
    const input = await parseJsonBody(request, createEmployeeSchema);
    const meta = extractRequestMeta(request);
    return withIdempotency(
      { request, actorId: session.actor.userId, requestPayload: input },
      async () => {
        const result = await createEmployee(session.actor, input, meta);
        return { status: 201, body: result };
      },
    );
  });
}

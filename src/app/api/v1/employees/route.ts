import {
  handleAuthGet,
  handleIdempotentPost,
  parseSearchParams,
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
  return handleAuthGet((actor) =>
    listEmployees(
      actor,
      parseSearchParams(request, listEmployeesQuerySchema, {
        fixedMessage: "Parameter pencarian tidak valid.",
      }),
    ),
  );
}

export async function POST(request: Request) {
  return handleIdempotentPost(
    request,
    { schema: createEmployeeSchema },
    async ({ actor, body, meta }) => ({
      status: 201,
      body: await createEmployee(actor, body, meta),
    }),
  );
}

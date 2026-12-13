import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  localizedJson,
  parseJsonBody,
} from "@/server/http/route";
import { activateAccountSchema } from "@/server/modules/auth/auth.schema";
import { activateAccount } from "@/server/modules/auth/auth.service";

export async function POST(request: Request) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const input = await parseJsonBody(request, activateAccountSchema);
    const meta = extractRequestMeta(request);
    const result = await activateAccount(input, meta);
    return localizedJson(result, { status: 200 });
  });
}

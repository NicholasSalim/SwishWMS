import {
  assertSameOrigin,
  extractRequestMeta,
  handleApiRoute,
  localizedJson,
  parseJsonBody,
} from "@/server/http/route";
import { forgotPasswordSchema } from "@/server/modules/auth/auth.schema";
import { requestPasswordReset } from "@/server/modules/auth/auth.service";

export async function POST(request: Request) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const input = await parseJsonBody(request, forgotPasswordSchema);
    const meta = extractRequestMeta(request);
    const result = await requestPasswordReset(input, meta);
    return localizedJson(result, { status: 200 });
  });
}

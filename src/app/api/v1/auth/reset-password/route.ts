import {
  assertSameOrigin,
  clearSessionCookie,
  extractRequestMeta,
  handleApiRoute,
  localizedJson,
  parseJsonBody,
} from "@/server/http/route";
import { resetPasswordSchema } from "@/server/modules/auth/auth.schema";
import { resetPasswordWithToken } from "@/server/modules/auth/auth.service";

export async function POST(request: Request) {
  return handleApiRoute(async () => {
    assertSameOrigin(request);
    const input = await parseJsonBody(request, resetPasswordSchema);
    const meta = extractRequestMeta(request);
    const result = await resetPasswordWithToken(input, meta);
    await clearSessionCookie();
    return localizedJson(result, { status: 200 });
  });
}

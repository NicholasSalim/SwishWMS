import { InvalidTokenCard } from "@/components/auth/invalid-token-card";
import { isValidAccountToken } from "@/server/modules/auth/auth.service";
import { ResetPasswordClient } from "./reset-password-client";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const params = await searchParams;
  const rawToken = Array.isArray(params.token) ? params.token[0] : params.token;
  const valid = await isValidAccountToken(rawToken, "PASSWORD_RESET");

  if (!valid || !rawToken) {
    return <InvalidTokenCard />;
  }

  return <ResetPasswordClient token={rawToken.trim()} />;
}

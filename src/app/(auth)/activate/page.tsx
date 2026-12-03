import { InvalidTokenCard } from "@/components/auth/invalid-token-card";
import { isValidAccountToken } from "@/server/modules/auth/auth.service";
import { ActivateClient } from "./activate-client";

export const dynamic = "force-dynamic";

export default async function ActivatePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const params = await searchParams;
  const rawToken = Array.isArray(params.token) ? params.token[0] : params.token;
  const valid = await isValidAccountToken(rawToken, "ACCOUNT_ACTIVATION");

  if (!valid || !rawToken) {
    return <InvalidTokenCard />;
  }

  return <ActivateClient token={rawToken.trim()} />;
}

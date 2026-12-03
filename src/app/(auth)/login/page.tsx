import { LoginClient } from "./login-client";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string | string[] }>;
}) {
  const params = await searchParams;
  const rawNotice = Array.isArray(params.notice)
    ? params.notice[0]
    : params.notice;
  const notice =
    rawNotice === "activated" || rawNotice === "password_reset"
      ? rawNotice
      : undefined;

  return <LoginClient notice={notice} />;
}

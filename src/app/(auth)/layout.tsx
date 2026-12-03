import { redirect } from "next/navigation";
import { AuthShell } from "@/components/layout/auth-shell";
import { getCurrentSession } from "@/server/http/route";

export const dynamic = "force-dynamic";

export default async function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getCurrentSession();
  if (session) {
    if (session.actor.mustChangePassword) {
      redirect("/settings/account");
    }
    redirect("/dashboard");
  }

  return <AuthShell>{children}</AuthShell>;
}

import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/http/route";

export const dynamic = "force-dynamic";

export default async function RootPage() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }

  if (session.actor.mustChangePassword) {
    redirect("/settings/account");
  }

  redirect("/dashboard");
}

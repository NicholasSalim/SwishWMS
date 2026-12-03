import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/http/route";

export default async function ChangePasswordRedirectPage() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  redirect("/settings/account");
}

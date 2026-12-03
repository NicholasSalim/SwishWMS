import { redirect } from "next/navigation";
import { getCurrentSession } from "@/server/http/route";
import { AccountSettingsClient } from "./account-settings-client";

export default async function AccountSettingsPage() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }

  return (
    <AccountSettingsClient
      employeeCode={session.actor.employeeCode}
      fullName={session.actor.fullName}
      email={session.actor.email}
      roles={session.actor.roles}
      mustChangePassword={session.actor.mustChangePassword}
    />
  );
}

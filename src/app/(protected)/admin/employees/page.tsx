import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { EmployeesClient } from "./employees-client";

export default async function AdminEmployeesPage() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  if (session.actor.mustChangePassword) {
    redirect("/settings/account");
  }

  if (!hasPermission(session.actor, "employee:read")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses manajemen karyawan.
      </Alert>
    );
  }

  return (
    <EmployeesClient
      currentUserId={session.actor.userId}
      canCreate={hasPermission(session.actor, "employee:create")}
      canUpdate={hasPermission(session.actor, "employee:update")}
      canDeactivate={hasPermission(session.actor, "employee:deactivate")}
      canRecover={hasPermission(session.actor, "account:recover")}
      canRevokeSessions={hasPermission(session.actor, "session:revoke")}
    />
  );
}

import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { EmployeesClient } from "./employees-client";

export default async function AdminEmployeesPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "employee:read")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses manajemen karyawan." />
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

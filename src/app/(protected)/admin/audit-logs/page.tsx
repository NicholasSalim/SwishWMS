import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { AuditLogsClient } from "./audit-logs-client";

export default async function AdminAuditLogsPage() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  if (session.actor.mustChangePassword) {
    redirect("/settings/account");
  }

  if (!hasPermission(session.actor, "audit_log:read")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses log audit sistem.
      </Alert>
    );
  }

  return <AuditLogsClient />;
}

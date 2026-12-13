import { requirePageSession } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";
import { AuditLogsClient } from "./audit-logs-client";

export default async function AdminAuditLogsPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "audit_log:read")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengakses log audit sistem.
      </Alert>
    );
  }

  return <AuditLogsClient />;
}

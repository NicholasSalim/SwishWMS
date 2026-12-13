import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { AuditLogsClient } from "./audit-logs-client";

export default async function AdminAuditLogsPage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "audit_log:read")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengakses log audit sistem." />
    );
  }

  return <AuditLogsClient />;
}

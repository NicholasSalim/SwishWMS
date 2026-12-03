import { redirect } from "next/navigation";
import { AppSidebarShell } from "@/components/layout/app-sidebar-shell";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }

  const { actor } = session;
  const canReadEmployees = hasPermission(actor, "employee:read");
  const canReadAuditLogs = hasPermission(actor, "audit_log:read");

  return (
    <AppSidebarShell
      actor={{
        fullName: actor.fullName,
        employeeCode: actor.employeeCode,
        email: actor.email,
      }}
      canReadEmployees={canReadEmployees}
      canReadAuditLogs={canReadAuditLogs}
    >
      {children}
    </AppSidebarShell>
  );
}

import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { RecoverEmployeeClient } from "./recover-employee-client";

export default async function RecoverEmployeePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "account:recover")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk memulihkan akun karyawan." />
    );
  }

  const { id } = await params;
  return <RecoverEmployeeClient employeeId={id} />;
}

import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { RecoverEmployeeClient } from "./recover-employee-client";

export default async function RecoverEmployeePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  if (session.actor.mustChangePassword) {
    redirect("/settings/account");
  }

  if (!hasPermission(session.actor, "account:recover")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk memulihkan akun karyawan.
      </Alert>
    );
  }

  const { id } = await params;
  return <RecoverEmployeeClient employeeId={id} />;
}

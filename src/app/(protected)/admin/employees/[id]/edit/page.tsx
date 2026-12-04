import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { EditEmployeeClient } from "./edit-employee-client";

export default async function EditEmployeePage({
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

  if (!hasPermission(session.actor, "employee:update")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk mengubah data karyawan.
      </Alert>
    );
  }

  const { id } = await params;
  return <EditEmployeeClient employeeId={id} />;
}

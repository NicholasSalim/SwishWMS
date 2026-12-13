import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { EditEmployeeClient } from "./edit-employee-client";

export default async function EditEmployeePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "employee:update")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk mengubah data karyawan." />
    );
  }

  const { id } = await params;
  return <EditEmployeeClient employeeId={id} />;
}

import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { hasPermission } from "@/server/security/rbac";
import { NewEmployeeClient } from "./new-employee-client";

export default async function NewEmployeePage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "employee:create")) {
    return (
      <ServerAlert message="Anda tidak memiliki izin untuk membuat akun karyawan." />
    );
  }

  return <NewEmployeeClient />;
}

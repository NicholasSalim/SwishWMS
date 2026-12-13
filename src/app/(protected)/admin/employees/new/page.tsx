import { requirePageSession } from "@/server/http/page";
import { Alert } from "@/components/ui/alert";
import { hasPermission } from "@/server/security/rbac";
import { NewEmployeeClient } from "./new-employee-client";

export default async function NewEmployeePage() {
  const session = await requirePageSession();

  if (!hasPermission(session.actor, "employee:create")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk membuat akun karyawan.
      </Alert>
    );
  }

  return <NewEmployeeClient />;
}

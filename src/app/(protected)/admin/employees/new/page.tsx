import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession } from "@/server/http/route";
import { hasPermission } from "@/server/security/rbac";
import { NewEmployeeClient } from "./new-employee-client";

export default async function NewEmployeePage() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  if (session.actor.mustChangePassword) {
    redirect("/settings/account");
  }

  if (!hasPermission(session.actor, "employee:create")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk membuat akun karyawan.
      </Alert>
    );
  }

  return <NewEmployeeClient />;
}

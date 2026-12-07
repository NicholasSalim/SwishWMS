import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession, parseRouteId } from "@/server/http/route";
import { getPickingTaskById } from "@/server/modules/outbound/picking.service";
import { hasPermission } from "@/server/security/rbac";
import { PickingDetailClient } from "./picking-detail-client";

export default async function PickingTaskDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  const { id } = await params;
  let task;
  try {
    task = await getPickingTaskById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <Alert variant="error">
        {err instanceof Error ? err.message : "Tugas picking tidak ditemukan."}
      </Alert>
    );
  }

  return (
    <PickingDetailClient
      task={{
        ...task,
        pickedAt: task.pickedAt?.toISOString() ?? null,
        createdAt: task.createdAt.toISOString(),
      }}
      canExecute={hasPermission(session.actor, "picking:execute")}
    />
  );
}

import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { parseRouteId } from "@/server/http/route";
import { getPickingTaskById } from "@/server/modules/outbound/picking.service";
import { hasPermission } from "@/server/security/rbac";
import { PickingDetailClient } from "./picking-detail-client";

export default async function PickingTaskDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageSession();

  const { id } = await params;
  let task;
  try {
    task = await getPickingTaskById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <ServerAlert
        message={
          err instanceof Error ? err.message : "Tugas picking tidak ditemukan."
        }
      />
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

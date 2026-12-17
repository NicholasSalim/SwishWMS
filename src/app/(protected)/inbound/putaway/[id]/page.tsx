import { requirePageSession } from "@/server/http/page";
import { ServerAlert } from "@/components/ui/server-alert";
import { parseRouteId } from "@/server/http/route";
import { getPutawayTaskById } from "@/server/modules/inbound/putaway.service";
import { hasPermission } from "@/server/security/rbac";
import { PutawayDetailClient } from "./putaway-detail-client";

export default async function PutawayDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requirePageSession();

  const { id } = await params;
  let task;
  try {
    task = await getPutawayTaskById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <ServerAlert
        message={
          err instanceof Error ? err.message : "Tugas putaway tidak ditemukan."
        }
      />
    );
  }

  return (
    <PutawayDetailClient
      task={{
        ...task,
        completedAt: task.completedAt?.toISOString() ?? null,
        createdAt: task.createdAt.toISOString(),
      }}
      canExecute={hasPermission(session.actor, "putaway:execute")}
      canScan={hasPermission(session.actor, "barcode:scan")}
    />
  );
}

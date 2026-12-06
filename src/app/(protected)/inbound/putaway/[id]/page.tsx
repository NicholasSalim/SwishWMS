import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { getCurrentSession, parseRouteId } from "@/server/http/route";
import { getPutawayTaskById } from "@/server/modules/inbound/putaway.service";
import { hasPermission } from "@/server/security/rbac";
import { PutawayDetailClient } from "./putaway-detail-client";

export default async function PutawayDetailPage({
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
    task = await getPutawayTaskById(session.actor, parseRouteId(id));
  } catch (err) {
    return (
      <Alert variant="error">
        {err instanceof Error ? err.message : "Tugas putaway tidak ditemukan."}
      </Alert>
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

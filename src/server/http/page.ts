import { redirect } from "next/navigation";
import { prisma } from "@/server/db/prisma";
import { getCurrentSession } from "@/server/http/route";
import type { AuthenticatedActor } from "@/server/security/rbac";
import type { ValidatedSession } from "@/server/security/session";

export interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

export async function requirePageSession(options?: {
  allowMustChangePassword?: boolean;
}): Promise<ValidatedSession> {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword && !options?.allowMustChangePassword) {
    redirect("/settings/account");
  }
  return session;
}

export async function getAssignedWarehouses(
  actor: AuthenticatedActor,
  options?: { activeOnly?: boolean },
): Promise<WarehouseOption[]> {
  const assignedIds = Array.from(actor.warehouseIds);
  if (assignedIds.length === 0) return [];
  return prisma.warehouse.findMany({
    where: {
      id: { in: assignedIds },
      ...(options?.activeOnly ? { isActive: true } : {}),
    },
    orderBy: { code: "asc" },
    select: { id: true, code: true, name: true },
  });
}

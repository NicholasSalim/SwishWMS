import { redirect } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { prisma } from "@/server/db/prisma";
import { getCurrentSession } from "@/server/http/route";
import { decimalToNumber, roundQty } from "@/server/modules/inventory/inventory.service";
import { hasPermission } from "@/server/security/rbac";
import { NewDoClient } from "./new-do-client";

export default async function NewDeliveryOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ salesOrderId?: string }>;
}) {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.actor.mustChangePassword) redirect("/settings/account");

  if (!hasPermission(session.actor, "do:manage")) {
    return (
      <Alert variant="error">
        Anda tidak memiliki izin untuk membuat Delivery Order.
      </Alert>
    );
  }

  const sp = await searchParams;
  const assignedIds = Array.from(session.actor.warehouseIds);

  const [salesOrders, stagingLocations] =
    assignedIds.length > 0
      ? await Promise.all([
          prisma.salesOrder.findMany({
            where: {
              warehouseId: { in: assignedIds },
              status: { in: ["APPROVED", "PARTIALLY_FULFILLED"] },
            },
            orderBy: { createdAt: "desc" },
            include: {
              warehouse: { select: { id: true, code: true, name: true } },
              customer: { select: { id: true, code: true, name: true } },
              items: {
                include: {
                  product: { select: { id: true, sku: true, name: true, baseUom: true } },
                },
              },
            },
          }),
          prisma.location.findMany({
            where: {
              warehouseId: { in: assignedIds },
              type: "STAGING",
              isActive: true,
            },
            orderBy: { code: "asc" },
            select: { id: true, warehouseId: true, code: true, name: true },
          }),
        ])
      : [[], []];

  // Compute unallocated active reserved qty per SO item
  const allSoItemIds = salesOrders.flatMap((so) => so.items.map((i) => i.id));
  const [activeReservations, openTasks] =
    allSoItemIds.length > 0
      ? await Promise.all([
          prisma.inventoryReservation.findMany({
            where: {
              referenceType: "SALES_ORDER_ITEM",
              referenceId: { in: allSoItemIds },
              status: "ACTIVE",
            },
            select: { id: true, referenceId: true, qty: true },
          }),
          prisma.pickingTask.findMany({
            where: {
              deliveryOrder: { status: { not: "CANCELLED" } },
              status: { in: ["PENDING", "IN_PROGRESS"] },
              reservationId: { not: null },
            },
            select: {
              reservationId: true,
              requiredBaseQty: true,
              pickedBaseQty: true,
            },
          }),
        ])
      : [[], []];

  const allocatedByRes = new Map<string, number>();
  for (const t of openTasks) {
    if (!t.reservationId) continue;
    const rem = roundQty(
      Math.max(
        0,
        decimalToNumber(t.requiredBaseQty) - decimalToNumber(t.pickedBaseQty),
      ),
    );
    allocatedByRes.set(
      t.reservationId,
      roundQty((allocatedByRes.get(t.reservationId) ?? 0) + rem),
    );
  }

  const freeBySoItem = new Map<string, number>();
  for (const r of activeReservations) {
    const free = roundQty(
      Math.max(0, decimalToNumber(r.qty) - (allocatedByRes.get(r.id) ?? 0)),
    );
    if (free > 0) {
      freeBySoItem.set(
        r.referenceId,
        roundQty((freeBySoItem.get(r.referenceId) ?? 0) + free),
      );
    }
  }

  const eligibleSos = salesOrders
    .map((so) => ({
      id: so.id,
      code: so.code,
      warehouse: so.warehouse,
      customer: so.customer,
      items: so.items
        .map((it) => ({
          id: it.id,
          product: it.product,
          freeReservedBaseQty: freeBySoItem.get(it.id) ?? 0,
        }))
        .filter((it) => it.freeReservedBaseQty > 0),
    }))
    .filter((so) => so.items.length > 0);

  return (
    <NewDoClient
      salesOrders={eligibleSos}
      stagingLocations={stagingLocations}
      defaultSalesOrderId={sp.salesOrderId}
    />
  );
}

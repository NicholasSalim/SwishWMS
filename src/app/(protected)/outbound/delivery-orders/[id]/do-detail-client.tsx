"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Box, Printer, Truck, XCircle } from "lucide-react";
import { useActorPermissions } from "@/components/providers/actor-permissions";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { canAccessOutboundTab } from "@/lib/navigation-access";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { useSubmitLock } from "@/hooks/use-submit-lock";
import { formatDateTimeId, formatNumberId } from "@/lib/format";
import type {
  DeliveryOrderStatusValue,
  PickingTaskStatusValue,
} from "@/server/modules/outbound/outbound.schema";

interface DoDetailProps {
  deliveryOrder: {
    id: string;
    code: string;
    status: DeliveryOrderStatusValue;
    notes: string | null;
    warehouse: { id: string; code: string; name: string };
    stagingLocation: { id: string; code: string; name: string };
    salesOrder: {
      id: string;
      code: string;
      customer: { id: string; code: string; name: string };
    };
    shipment: {
      id: string;
      code: string;
      suratJalanCode: string;
      status: string;
      dispatchedAt: string | null;
    } | null;
    createdAt: string;
    items: Array<{
      id: string;
      product: { id: string; sku: string; name: string; baseUom: string };
      requestedBaseQty: number;
      pickedBaseQty: number;
      checkedBaseQty: number;
      packedBaseQty: number;
      dispatchedBaseQty: number;
    }>;
    pickingTasks: Array<{
      id: string;
      code: string;
      status: PickingTaskStatusValue;
      product: { id: string; sku: string; name: string; baseUom: string };
      fromLocation: { id: string; code: string; name: string };
      toLocation: { id: string; code: string; name: string };
      requiredBaseQty: number;
      pickedBaseQty: number;
      pickedAt: string | null;
    }>;
    packages: Array<{
      id: string;
      code: string;
      weightKg: number;
      lengthCm: number | null;
      widthCm: number | null;
      heightCm: number | null;
      notes: string | null;
      verifiedAt: string | null;
      createdAt: string;
      items: Array<{
        id: string;
        deliveryOrderItemId: string;
        product: { id: string; sku: string; name: string; baseUom: string };
        qtyBase: number;
      }>;
    }>;
  };
  canManageDo: boolean;
  canCheck: boolean;
  canPack: boolean;
  canDispatch: boolean;
}

export function DoDetailClient({
  deliveryOrder: d,
  canManageDo,
  canCheck,
  canPack,
  canDispatch,
}: DoDetailProps) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const permissions = useActorPermissions();
  const canReadSo = canAccessOutboundTab(permissions, "so");
  const canReadShipments = canAccessOutboundTab(permissions, "shipments");
  const canReadPicking = canAccessOutboundTab(permissions, "picking");
  const canPrint = permissions.has("document:print");
  const confirm = useConfirm();
  const toast = useToast();
  const { submitting: busy, run: runLock } = useSubmitLock();

  async function handleCancel() {
    const ok = await confirm({
      title: messages.outbound.doCancelButton,
      description: messages.outbound.doCancelConfirm.replace("{code}", d.code),
      confirmLabel: messages.outbound.doCancelButton,
      cancelLabel: messages.common.cancel,
      destructive: true,
    });
    if (!ok) return;

    await runLock(async () => {
      try {
        const res = await fetch(`/api/v1/delivery-orders/${d.id}/cancel`, {
          method: "POST",
          headers: { "Idempotency-Key": crypto.randomUUID() },
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data?.error?.message ?? messages.outbound.doCancelError);
          return false;
        }
        toast.success(messages.toasts.doCancelled);
        router.refresh();
        return true;
      } catch {
        toast.error(messages.common.networkError);
        return false;
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 print:hidden">
        <div className="space-y-1">
          <Link
            href="/outbound/delivery-orders"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {messages.outbound.doBackToList}
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-2xl font-semibold tracking-tight">
              {d.code}
            </h1>
            <Badge>{messages.outbound.doStatusLabels[d.status]}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            SO:{" "}
            {canReadSo ? (
              <Link
                href={`/outbound/sales-orders/${d.salesOrder.id}`}
                className="font-mono text-foreground hover:underline"
              >
                {d.salesOrder.code}
              </Link>
            ) : (
              <span className="font-mono text-foreground">
                {d.salesOrder.code}
              </span>
            )}{" "}
            · {d.salesOrder.customer.name} · Staging:{" "}
            <span className="font-mono">{d.stagingLocation.code}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(d.status === "PICKED" || d.status === "CHECKING") &&
          (canCheck || canPack) ? (
            <Link
              href={`/outbound/packing/${d.id}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90"
            >
              <Box className="h-4 w-4" />
              {messages.outbound.packOpenStationButton}
            </Link>
          ) : null}

          {d.status === "PACKED" && !d.shipment && canDispatch ? (
            <Link
              href={`/outbound/shipments/new?deliveryOrderId=${d.id}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90"
            >
              <Truck className="h-4 w-4" />
              {messages.outbound.doCreateShipmentButton}
            </Link>
          ) : null}

          {d.shipment && canReadShipments ? (
            <Link
              href={`/outbound/shipments/${d.shipment.id}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-input bg-background px-3.5 text-sm font-medium hover:bg-accent"
            >
              <Truck className="h-4 w-4" />
              {d.shipment.suratJalanCode}
            </Link>
          ) : null}

          {d.status === "OPEN" && canManageDo ? (
            <Button variant="destructive" onClick={handleCancel} disabled={busy}>
              <XCircle className="mr-1.5 h-4 w-4" />
              {messages.outbound.doCancelButton}
            </Button>
          ) : null}
        </div>
      </div>


      {/* Line Items Progress */}
      <Card className="overflow-hidden">
        <CardHeader className="border-b border-border py-3.5">
          <CardTitle className="text-base">
            {messages.outbound.soItemsTitle}
          </CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.soFieldProduct}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.doColRequested}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.doColPicked}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.doColChecked}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.doColPacked}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.doColDispatched}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {d.items.map((it) => (
                <tr key={it.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium">{it.product.name}</div>
                    <div className="font-mono text-xs text-muted-foreground">
                      {it.product.sku}
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {formatNumberId(it.requestedBaseQty)} {it.product.baseUom}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {formatNumberId(it.pickedBaseQty)} {it.product.baseUom}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {formatNumberId(it.checkedBaseQty)} {it.product.baseUom}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {formatNumberId(it.packedBaseQty)} {it.product.baseUom}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {formatNumberId(it.dispatchedBaseQty)} {it.product.baseUom}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Picking Tasks */}
      <Card className="overflow-hidden">
        <CardHeader className="border-b border-border py-3.5">
          <CardTitle className="text-base">
            {messages.outbound.doPickingTasksTitle}
          </CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.pickColCode}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.pickColProduct}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.pickColRoute}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.pickColQty}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.pickColStatus}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {d.pickingTasks.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-3">
                    {canReadPicking ? (
                      <Link
                        href={`/outbound/picking/${t.id}`}
                        className="font-mono text-xs font-semibold hover:underline"
                      >
                        {t.code}
                      </Link>
                    ) : (
                      <span className="font-mono text-xs font-semibold">
                        {t.code}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span className="font-mono font-medium">
                      {t.product.sku}
                    </span>{" "}
                    — {t.product.name}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {t.fromLocation.code} → {t.toLocation.code}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {formatNumberId(t.pickedBaseQty)} /{" "}
                    {formatNumberId(t.requiredBaseQty)} {t.product.baseUom}
                  </td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={t.status === "COMPLETED" ? "default" : "outline"}
                    >
                      {messages.outbound.pickStatusLabels[t.status]}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Created Packages Summary */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border py-3.5">
          <CardTitle className="text-base">
            {messages.outbound.doPackingTitle}
          </CardTitle>
          {d.packages.length > 0 && canPrint ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="print:hidden"
              onClick={() => window.print()}
            >
              <Printer className="mr-1.5 h-3.5 w-3.5" />
              {messages.outbound.doPrintLabel}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="p-5">
          {d.packages.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {messages.outbound.doPackagesEmpty}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {d.packages.map((pkg) => (
                <div
                  key={pkg.id}
                  className="space-y-2 rounded-lg border border-border p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold">
                      {pkg.code}
                    </span>
                    <Badge variant={pkg.verifiedAt ? "default" : "outline"}>
                      {pkg.verifiedAt
                        ? messages.outbound.shipVerifiedBadge
                        : messages.outbound.shipUnverifiedBadge}
                    </Badge>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {formatNumberId(pkg.weightKg)} kg
                    {pkg.lengthCm && pkg.widthCm && pkg.heightCm
                      ? ` · ${pkg.lengthCm}×${pkg.widthCm}×${pkg.heightCm} cm`
                      : ""}
                    {" · "}
                    {formatDateTimeId(pkg.createdAt)}
                  </div>
                  <ul className="space-y-1 border-t border-border pt-2 text-xs">
                    {pkg.items.map((pi) => (
                      <li key={pi.id} className="flex justify-between">
                        <span>
                          <span className="font-mono">{pi.product.sku}</span> —{" "}
                          {pi.product.name}
                        </span>
                        <span className="font-mono font-medium">
                          {formatNumberId(pi.qtyBase)} {pi.product.baseUom}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

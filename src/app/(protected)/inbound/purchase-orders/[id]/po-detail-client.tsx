"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Pencil, Truck, XCircle } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { useSubmitLock } from "@/hooks/use-submit-lock";
import { formatCurrencyIdr, formatDateId, formatDateTimeId, formatNumberId } from "@/lib/format";
import type {
  InboundDeliveryStatusValue,
  PurchaseOrderStatusValue,
} from "@/server/modules/inbound/inbound.schema";

interface PoDetailProps {
  po: {
    id: string;
    code: string;
    warehouse: { id: string; code: string; name: string };
    supplier: {
      id: string;
      code: string;
      name: string;
      email: string | null;
      phone: string | null;
    };
    status: PurchaseOrderStatusValue;
    expectedDate: string | null;
    notes: string | null;
    createdBy: { employeeCode: string; fullName: string };
    approvedBy: { employeeCode: string; fullName: string } | null;
    approvedAt: string | null;
    cancelledAt: string | null;
    createdAt: string;
    items: Array<{
      id: string;
      product: { id: string; sku: string; name: string; baseUom: string };
      uomCode: string;
      orderedQty: number;
      orderedBaseQty: number;
      receivedBaseQty: number;
      remainingBaseQty: number;
      unitPrice: number | null;
    }>;
    deliveries: Array<{
      id: string;
      code: string;
      supplierDeliveryNote: string | null;
      carrierName: string | null;
      vehicleNumber: string | null;
      status: InboundDeliveryStatusValue;
      arrivedAt: string | null;
      createdAt: string;
    }>;
  };
  canApprove: boolean;
  canApproveOrder: boolean;
  canManage: boolean;
  canManageDeliveries: boolean;
}

export function PoDetailClient({
  po,
  canApprove,
  canApproveOrder,
  canManage,
  canManageDeliveries,
}: PoDetailProps) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const confirm = useConfirm();
  const toast = useToast();
  const { submitting: busy, run: runLock } = useSubmitLock();

  async function runAction(action: "approve" | "cancel") {
    const template =
      action === "approve"
        ? messages.inbound.poConfirmApprove
        : messages.inbound.poConfirmCancel;
    const ok = await confirm({
      title:
        action === "approve"
          ? messages.inbound.poApprove
          : messages.inbound.poCancel,
      description: template.replace("{code}", po.code),
      confirmLabel:
        action === "approve"
          ? messages.inbound.poApprove
          : messages.inbound.poCancel,
      destructive: action === "cancel",
    });
    if (!ok) return;

    await runLock(async (idempotencyKey) => {
      try {
        const res = await fetch(`/api/v1/purchase-orders/${po.id}/${action}`, {
          method: "POST",
          headers: { "Idempotency-Key": idempotencyKey },
        });
        const payload = (await res.json()) as { error?: { message?: string } };
        if (!res.ok) {
          toast.error(payload.error?.message ?? messages.inbound.poActionError);
          return false;
        }
        toast.success(
          action === "approve"
            ? messages.toasts.poApproved
            : messages.toasts.poCancelled,
        );
        router.refresh();
        return true;
      } catch {
        toast.error(messages.common.networkError);
        return false;
      }
    });
  }

  const hasActiveDelivery = po.deliveries.some(
    (d) =>
      d.status === "SCHEDULED" ||
      d.status === "ARRIVED" ||
      d.status === "RECEIVING",
  );
  const canRegisterDelivery =
    canManageDeliveries &&
    !hasActiveDelivery &&
    (po.status === "APPROVED" || po.status === "PARTIALLY_RECEIVED");

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            href="/inbound/purchase-orders"
            className="mb-2 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {messages.inbound.poBackToList}
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-xl font-semibold tracking-tight">
              {po.code}
            </h1>
            <Badge
              variant={
                po.status === "CANCELLED"
                  ? "destructive"
                  : po.status === "DRAFT"
                    ? "outline"
                    : "default"
              }
            >
              {messages.inbound.poStatusLabels[po.status]}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {po.warehouse.code} — {po.warehouse.name} · {po.supplier.name} (
            {po.supplier.code})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {po.status === "DRAFT" && canManage ? (
            <Link
              href={`/inbound/purchase-orders/${po.id}/edit`}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
            >
              <Pencil className="h-3.5 w-3.5" />
              {messages.inbound.poEditButton}
            </Link>
          ) : null}

          {po.status === "DRAFT" && canApproveOrder ? (
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => runAction("approve")}
            >
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              {messages.inbound.poApprove}
            </Button>
          ) : null}

          {canRegisterDelivery ? (
            <Link
              href={`/inbound/deliveries/new?poId=${po.id}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
            >
              <Truck className="h-3.5 w-3.5" />
              {messages.inbound.poRegisterDelivery}
            </Link>
          ) : null}

          {!hasActiveDelivery &&
          ((po.status === "DRAFT" && (canManage || canApprove)) ||
            (po.status === "APPROVED" && canApprove)) ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => runAction("cancel")}
            >
              <XCircle className="mr-1.5 h-4 w-4 text-destructive" />
              {messages.inbound.poCancel}
            </Button>
          ) : null}
        </div>
      </div>


      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4 text-sm">
            <p className="text-xs text-muted-foreground">
              {messages.inbound.poColExpected}
            </p>
            <p className="mt-1 font-medium">
              {po.expectedDate ? formatDateId(po.expectedDate) : "—"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-sm">
            <p className="text-xs text-muted-foreground">
              {messages.inbound.poCreatedBy}
            </p>
            <p className="mt-1 font-medium">
              {po.createdBy.fullName} ({po.createdBy.employeeCode})
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-sm">
            <p className="text-xs text-muted-foreground">
              {messages.inbound.poApprovedBy}
            </p>
            <p className="mt-1 font-medium">
              {po.approvedBy
                ? `${po.approvedBy.fullName} (${po.approvedBy.employeeCode})`
                : "—"}
            </p>
          </CardContent>
        </Card>
      </div>

      {po.notes ? (
        <Card>
          <CardContent className="p-4 text-sm text-muted-foreground">
            {po.notes}
          </CardContent>
        </Card>
      ) : null}

      <Card className="overflow-hidden">
        <CardHeader className="pb-3">
          <CardTitle>{messages.inbound.poItemsHeading}</CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-y border-border bg-muted/40 text-xs font-medium text-muted-foreground">
                <th className="px-4 py-3">{messages.inventory.colProduct}</th>
                <th className="px-4 py-3 text-right">
                  {messages.inbound.poColOrdered}
                </th>
                <th className="px-4 py-3 text-right">
                  {messages.inbound.poColReceived}
                </th>
                <th className="px-4 py-3 text-right">
                  {messages.inbound.poColRemaining}
                </th>
                <th className="px-4 py-3 text-right">
                  {messages.inbound.poColPrice}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {po.items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-foreground">
                      {item.product.name}
                    </div>
                    <div className="font-mono text-xs text-muted-foreground">
                      {item.product.sku}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">
                    {formatNumberId(item.orderedQty)} {item.uomCode}
                    {item.uomCode !== item.product.baseUom ? (
                      <div className="text-[11px] text-muted-foreground">
                        ({formatNumberId(item.orderedBaseQty)}{" "}
                        {item.product.baseUom})
                      </div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-muted-foreground">
                    {formatNumberId(item.receivedBaseQty)} {item.product.baseUom}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-medium tabular-nums">
                    {formatNumberId(item.remainingBaseQty)} {item.product.baseUom}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-muted-foreground">
                    {item.unitPrice !== null
                      ? formatCurrencyIdr(item.unitPrice)
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader className="pb-3">
          <CardTitle>{messages.inbound.poLinkedDeliveries}</CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          {po.deliveries.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">
              {messages.inbound.poNoDeliveries}
            </p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-y border-border bg-muted/40 text-xs font-medium text-muted-foreground">
                  <th className="px-4 py-3">{messages.inbound.delColCode}</th>
                  <th className="px-4 py-3">{messages.inbound.delColCarrier}</th>
                  <th className="px-4 py-3">{messages.inbound.delColStatus}</th>
                  <th className="px-4 py-3">
                    {messages.inbound.delColArrivedAt}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {po.deliveries.map((del) => (
                  <tr key={del.id}>
                    <td className="px-4 py-3 font-mono text-xs font-medium">
                      {del.code}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {del.supplierDeliveryNote ?? "—"}
                      {del.carrierName ? ` · ${del.carrierName}` : ""}
                      {del.vehicleNumber ? ` (${del.vehicleNumber})` : ""}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline">
                        {messages.inbound.delStatusLabels[del.status]}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {del.arrivedAt ? formatDateTimeId(del.arrivedAt) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>
    </div>
  );
}

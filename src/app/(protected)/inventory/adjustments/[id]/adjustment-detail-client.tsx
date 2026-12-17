"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Send, XCircle } from "lucide-react";
import { useActorPermissions } from "@/components/providers/actor-permissions";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { canAccessInventoryTab } from "@/lib/navigation-access";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useSubmitLock } from "@/hooks/use-submit-lock";
import { formatDateTimeId, formatNumberId } from "@/lib/format";
import type { AdjustmentStatusValue } from "@/server/modules/inventory-control/inventory-control.schema";
import type { StockStatusValue } from "@/server/modules/inventory/inventory.schema";

interface AdjustmentDetailProps {
  adjustment: {
    id: string;
    code: string;
    status: AdjustmentStatusValue;
    reason: string;
    rejectionReason: string | null;
    warehouse: { id: string; code: string; name: string };
    stockCount: { id: string; code: string } | null;
    requestedBy: { employeeCode: string; fullName: string };
    approvedBy: { employeeCode: string; fullName: string } | null;
    approvedAt: string | null;
    rejectedBy: { employeeCode: string; fullName: string } | null;
    rejectedAt: string | null;
    postedAt: string | null;
    createdAt: string;
    items: Array<{
      id: string;
      location: { id: string; code: string; name: string };
      product: { id: string; sku: string; name: string; baseUom: string };
      stockStatus: StockStatusValue;
      expectedQty: number;
      actualQty: number;
      qtyDelta: number;
      note: string | null;
    }>;
  };
  canCreate: boolean;
  canApprove: boolean;
}

export function AdjustmentDetailClient({
  adjustment: adj,
  canCreate,
  canApprove,
}: AdjustmentDetailProps) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const permissions = useActorPermissions();
  const canReadStockCounts = canAccessInventoryTab(permissions, "stock-counts");
  const confirm = useConfirm();
  const toast = useToast();
  const { submitting: busy, run: runLock } = useSubmitLock();
  const [rejectReason, setRejectReason] = useState("");

  async function runAction(
    endpoint: string,
    body?: Record<string, unknown>,
  ) {
    await runLock(async () => {
      try {
        const res = await fetch(`/api/v1/adjustments/${adj.id}/${endpoint}`, {
          method: "POST",
          headers: {
            ...(body ? { "Content-Type": "application/json" } : {}),
            "Idempotency-Key": crypto.randomUUID(),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(
            data?.error?.message ?? messages.inventoryControl.adjActionError,
          );
          return false;
        }
        if (endpoint === "submit") {
          toast.success(messages.toasts.adjustmentSubmitted);
        } else if (endpoint === "approve") {
          toast.success(messages.toasts.adjustmentPosted);
        } else if (endpoint === "reject") {
          toast.success(messages.toasts.adjustmentRejected);
        }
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
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/inventory/adjustments"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {messages.inventoryControl.adjBack}
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-2xl font-semibold tracking-tight">
              {adj.code}
            </h1>
            <Badge
              variant={
                adj.status === "POSTED"
                  ? "default"
                  : adj.status === "REJECTED"
                    ? "destructive"
                    : "outline"
              }
            >
              {messages.inventoryControl.adjStatusLabels[adj.status]}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {adj.warehouse.code} — {adj.warehouse.name} · {adj.reason}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {adj.status === "DRAFT" && canCreate ? (
            <Button onClick={() => void runAction("submit")} disabled={busy}>
              <Send className="mr-1.5 h-4 w-4" />
              {messages.inventoryControl.adjSendForApproval}
            </Button>
          ) : null}

          {adj.status === "PENDING_APPROVAL" && canApprove ? (
            <Button
              onClick={async () => {
                const ok = await confirm({
                  title: messages.inventoryControl.adjApprovePost,
                  description: messages.inventoryControl.adjApproveConfirm.replace(
                    "{code}",
                    adj.code,
                  ),
                  confirmLabel: messages.inventoryControl.adjApprovePost,
                  cancelLabel: messages.common.cancel,
                });
                if (ok) void runAction("approve");
              }}
              disabled={busy}
            >
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              {messages.inventoryControl.adjApprovePost}
            </Button>
          ) : null}
        </div>
      </div>

      {adj.rejectionReason ? (
        <Alert variant="error">{adj.rejectionReason}</Alert>
      ) : null}

      {adj.status === "PENDING_APPROVAL" && canApprove ? (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-2 p-4">
            <Input
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder={messages.inventoryControl.adjRejectReasonPlaceholder}
              className="w-full min-w-0 sm:w-auto sm:min-w-[240px] sm:flex-1"
            />
            <Button
              variant="destructive"
              disabled={busy || rejectReason.trim().length < 3}
              onClick={async () => {
                const ok = await confirm({
                  title: messages.inventoryControl.adjRejectButton,
                  description: `${messages.inventoryControl.adjRejectButton} ${adj.code}?`,
                  confirmLabel: messages.inventoryControl.adjRejectButton,
                  cancelLabel: messages.common.cancel,
                  destructive: true,
                });
                if (ok) {
                  void runAction("reject", {
                    rejectionReason: rejectReason.trim(),
                  });
                }
              }}
            >
              <XCircle className="mr-1.5 h-4 w-4" />
              {messages.inventoryControl.adjRejectButton}
            </Button>
          </CardContent>
        </Card>
      ) : null}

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
                <th className="px-4 py-3 font-medium">{messages.inventoryControl.adjFieldLocation}</th>
                <th className="px-4 py-3 font-medium">{messages.inventoryControl.adjFieldProduct}</th>
                <th className="px-4 py-3 font-medium">{messages.inventoryControl.adjFieldStockStatus}</th>
                <th className="px-4 py-3 text-right font-medium">{messages.inventoryControl.adjColExpected}</th>
                <th className="px-4 py-3 text-right font-medium">{messages.inventoryControl.adjColActual}</th>
                <th className="px-4 py-3 text-right font-medium">{messages.inventoryControl.adjColDelta}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {adj.items.map((it) => (
                <tr key={it.id}>
                  <td className="px-4 py-3 font-mono text-xs">{it.location.code}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{it.product.name}</div>
                    <div className="font-mono text-xs text-muted-foreground">{it.product.sku}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <Badge variant="outline">
                      {messages.inventory.statusLabels[it.stockStatus]}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs">
                    {formatNumberId(it.expectedQty)} {it.product.baseUom}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs">
                    {formatNumberId(it.actualQty)} {it.product.baseUom}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-semibold">
                    {it.qtyDelta > 0 ? "+" : ""}
                    {formatNumberId(it.qtyDelta)} {it.product.baseUom}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardContent className="grid grid-cols-1 gap-2 p-4 text-xs text-muted-foreground md:grid-cols-3">
          <div>
            {messages.inventoryControl.adjColRequester}: {adj.requestedBy.fullName} (
            {adj.requestedBy.employeeCode}) · {formatDateTimeId(adj.createdAt)}
          </div>
          {adj.approvedBy ? (
            <div>
              {messages.outbound.soApprovedBy}: {adj.approvedBy.fullName}
              {adj.postedAt ? ` · ${formatDateTimeId(adj.postedAt)}` : ""}
            </div>
          ) : null}
          {adj.stockCount ? (
            <div>
              Stock Opname:{" "}
              {canReadStockCounts ? (
                <Link
                  href={`/inventory/stock-counts/${adj.stockCount.id}`}
                  className="font-mono text-foreground hover:underline"
                >
                  {adj.stockCount.code}
                </Link>
              ) : (
                <span className="font-mono text-foreground">
                  {adj.stockCount.code}
                </span>
              )}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

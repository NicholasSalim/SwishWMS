"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, XCircle } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { useSubmitLock } from "@/hooks/use-submit-lock";
import { formatNumberId } from "@/lib/format";
import type { TransferStatusValue } from "@/server/modules/inventory-control/inventory-control.schema";
import type { StockStatusValue } from "@/server/modules/inventory/inventory.schema";

interface TransferDetailProps {
  transfer: {
    id: string;
    code: string;
    status: TransferStatusValue;
    notes: string | null;
    fromWarehouse: { id: string; code: string; name: string };
    items: Array<{
      id: string;
      product: { id: string; sku: string; name: string; baseUom: string };
      fromLocation: { id: string; code: string; name: string };
      toLocation: { id: string; code: string; name: string };
      fromStatus: StockStatusValue;
      toStatus: StockStatusValue;
      qtyBase: number;
    }>;
  };
  canConfirm: boolean;
  canCancel: boolean;
  requiresManagerApproval: boolean;
}

export function TransferDetailClient({
  transfer: trf,
  canConfirm,
  canCancel,
  requiresManagerApproval,
}: TransferDetailProps) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const confirm = useConfirm();
  const toast = useToast();
  const { submitting: busy, run: runLock } = useSubmitLock();

  async function runAction(endpoint: "confirm" | "cancel") {
    await runLock(async () => {
      try {
        const res = await fetch(`/api/v1/transfers/${trf.id}/${endpoint}`, {
          method: "POST",
          headers: { "Idempotency-Key": crypto.randomUUID() },
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(
            data?.error?.message ?? messages.inventoryControl.trfActionError,
          );
          return false;
        }
        toast.success(
          endpoint === "confirm"
            ? messages.toasts.transferConfirmed
            : messages.toasts.transferCancelled,
        );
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
            href="/inventory/transfers"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {messages.inventoryControl.trfBack}
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-2xl font-semibold tracking-tight">
              {trf.code}
            </h1>
            <Badge
              variant={
                trf.status === "COMPLETED"
                  ? "default"
                  : trf.status === "CANCELLED"
                    ? "destructive"
                    : "outline"
              }
            >
              {messages.inventoryControl.trfStatusLabels[trf.status]}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {trf.fromWarehouse.code} — {trf.fromWarehouse.name}
            {trf.notes ? ` · ${trf.notes}` : ""}
          </p>
        </div>

        {trf.status === "DRAFT" && (canConfirm || canCancel) ? (
          <div className="flex flex-wrap items-center gap-2">
            {canConfirm ? (
              <Button
                onClick={async () => {
                  const ok = await confirm({
                    title: messages.inventoryControl.trfConfirmButton,
                    description:
                      messages.inventoryControl.trfConfirmPrompt.replace(
                        "{code}",
                        trf.code,
                      ),
                    confirmLabel: messages.inventoryControl.trfConfirmButton,
                    cancelLabel: messages.common.cancel,
                  });
                  if (ok) void runAction("confirm");
                }}
                disabled={busy}
              >
                <CheckCircle2 className="mr-1.5 h-4 w-4" />
                {messages.inventoryControl.trfConfirmButton}
              </Button>
            ) : null}
            {canCancel ? (
              <Button
                variant="destructive"
                onClick={async () => {
                  const ok = await confirm({
                    title: messages.inventoryControl.trfCancelButton,
                    description:
                      messages.inventoryControl.trfCancelConfirm.replace(
                        "{code}",
                        trf.code,
                      ),
                    confirmLabel: messages.inventoryControl.trfCancelButton,
                    cancelLabel: messages.common.cancel,
                    destructive: true,
                  });
                  if (ok) void runAction("cancel");
                }}
                disabled={busy}
              >
                <XCircle className="mr-1.5 h-4 w-4" />
                {messages.inventoryControl.trfCancelButton}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {trf.status === "DRAFT" && requiresManagerApproval ? (
        <Alert variant="default">
          {messages.inventoryControl.trfManagerApprovalNotice}
        </Alert>
      ) : null}


      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">{messages.inventoryControl.adjFieldProduct}</th>
                <th className="px-4 py-3 font-medium">{messages.inventoryControl.trfFieldFromLoc}</th>
                <th className="px-4 py-3 font-medium">{messages.inventoryControl.trfFieldToLoc}</th>
                <th className="px-4 py-3 text-right font-medium">{messages.inventoryControl.trfFieldQty}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {trf.items.map((it) => (
                <tr key={it.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium">{it.product.name}</div>
                    <div className="font-mono text-xs text-muted-foreground">{it.product.sku}</div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span className="font-mono font-medium">{it.fromLocation.code}</span>{" "}
                    <Badge variant="outline" className="ml-1">
                      {messages.inventory.statusLabels[it.fromStatus]}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span className="font-mono font-medium">{it.toLocation.code}</span>{" "}
                    <Badge variant="outline" className="ml-1">
                      {messages.inventory.statusLabels[it.toStatus]}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs font-semibold">
                    {formatNumberId(it.qtyBase)} {it.product.baseUom}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

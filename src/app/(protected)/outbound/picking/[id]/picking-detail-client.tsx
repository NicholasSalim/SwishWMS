"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { BarcodeScannerInput } from "@/components/barcode/barcode-scanner-input";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { useSubmitLock } from "@/hooks/use-submit-lock";
import { formatNumberId } from "@/lib/format";
import { isFractionalUom } from "@/lib/uom";
import type { PickingTaskStatusValue } from "@/server/modules/outbound/outbound.schema";

interface PickingDetailProps {
  task: {
    id: string;
    code: string;
    status: PickingTaskStatusValue;
    warehouse: { id: string; code: string; name: string };
    deliveryOrder: {
      id: string;
      code: string;
      salesOrder: { code: string; customer: { name: string } };
    };
    product: { id: string; sku: string; name: string; baseUom: string };
    fromLocation: { id: string; code: string; name: string };
    toLocation: { id: string; code: string; name: string };
    requiredBaseQty: number;
    pickedBaseQty: number;
    remainingBaseQty: number;
    pickedAt: string | null;
    createdAt: string;
  };
  canExecute: boolean;
}

export function PickingDetailClient({ task, canExecute }: PickingDetailProps) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const confirm = useConfirm();
  const toast = useToast();
  const { submitting: busy, run: runLock } = useSubmitLock();

  const [pickedQty, setPickedQty] = useState(String(task.remainingBaseQty));
  useEffect(() => {
    setPickedQty(String(task.remainingBaseQty));
  }, [task.remainingBaseQty]);
  const [scannedLocationCode, setScannedLocationCode] = useState<string | null>(
    null,
  );
  const [scannedProductId, setScannedProductId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const fractional = isFractionalUom(task.product.baseUom);
  const isOpen = task.status === "PENDING" || task.status === "IN_PROGRESS";

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (!scannedLocationCode || !scannedProductId) {
      setError(messages.outbound.pickMustVerifyBoth);
      return;
    }
    const qtyNum = Number(pickedQty);
    if (
      !Number.isFinite(qtyNum) ||
      qtyNum <= 0 ||
      qtyNum > task.remainingBaseQty ||
      (!fractional && !Number.isInteger(qtyNum))
    ) {
      setError(messages.outbound.pickConfirmError);
      return;
    }

    const ok = await confirm({
      title: messages.outbound.pickConfirmButton,
      description: messages.outbound.pickConfirmPrompt
        .replace("{qty}", `${formatNumberId(qtyNum)} ${task.product.baseUom}`)
        .replace("{code}", task.code),
      confirmLabel: messages.outbound.pickConfirmButton,
      cancelLabel: messages.common.cancel,
    });
    if (!ok) return;

    await runLock(async () => {
      setError(null);
      try {
        const res = await fetch(`/api/v1/picking-tasks/${task.id}/confirm`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({
            pickedQty: qtyNum,
            scannedLocationCode,
            scannedProductId,
            notes: notes.trim() || null,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data?.error?.message ?? messages.outbound.pickConfirmError);
          return false;
        }
        toast.success(messages.toasts.pickingConfirmed);
        router.refresh();
        return true;
      } catch {
        setError(messages.common.networkError);
        return false;
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link
          href="/outbound/picking"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {messages.outbound.pickBackToList}
        </Link>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-mono text-2xl font-semibold tracking-tight">
            {task.code}
          </h1>
          <Badge variant={task.status === "COMPLETED" ? "default" : "outline"}>
            {messages.outbound.pickStatusLabels[task.status]}
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          DO:{" "}
          <Link
            href={`/outbound/delivery-orders/${task.deliveryOrder.id}`}
            className="font-mono text-foreground hover:underline"
          >
            {task.deliveryOrder.code}
          </Link>{" "}
          · {task.deliveryOrder.salesOrder.customer.name}
        </p>
      </div>

      {task.status === "COMPLETED" ? (
        <Alert variant="default">{messages.outbound.pickCompletedBanner}</Alert>
      ) : null}

      {error ? <Alert variant="error">{error}</Alert> : null}

      <Card>
        <CardContent className="grid grid-cols-1 gap-4 p-5 md:grid-cols-3">
          <div>
            <div className="text-xs text-muted-foreground">
              {messages.outbound.pickColProduct}
            </div>
            <div className="font-medium">{task.product.name}</div>
            <div className="font-mono text-xs text-muted-foreground">
              {task.product.sku}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">
              {messages.outbound.pickColRoute}
            </div>
            <div className="font-mono text-sm font-semibold">
              {task.fromLocation.code} → {task.toLocation.code}
            </div>
            <div className="text-xs text-muted-foreground">
              {task.fromLocation.name} → {task.toLocation.name}
            </div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">
              {messages.outbound.pickColQty}
            </div>
            <div className="font-mono text-sm font-semibold">
              {formatNumberId(task.pickedBaseQty)} /{" "}
              {formatNumberId(task.requiredBaseQty)} {task.product.baseUom}
            </div>
          </div>
        </CardContent>
      </Card>

      {isOpen && canExecute ? (
        <Card>
          <CardContent className="space-y-5 p-5">
            <div className="space-y-2">
              <BarcodeScannerInput
                warehouseId={task.warehouse.id}
                expectedKind="LOCATION"
                expectedLocationType="STORAGE"
                label={messages.outbound.pickScanLocationLabel}
                onScanMatch={(res) => {
                  if (res.kind !== "LOCATION") return;
                  if (
                    res.location.code.toUpperCase() !==
                    task.fromLocation.code.toUpperCase()
                  ) {
                    setError(
                      messages.outbound.pickWrongLocation
                        .replace("{scanned}", res.location.code)
                        .replace("{expected}", task.fromLocation.code),
                    );
                    return;
                  }
                  setError(null);
                  setScannedLocationCode(res.location.code);
                }}
              />
              {scannedLocationCode ? (
                <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  ✓ {messages.outbound.pickLocationVerified} ({scannedLocationCode})
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <BarcodeScannerInput
                warehouseId={task.warehouse.id}
                expectedKind="PRODUCT"
                expectedProductId={task.product.id}
                label={messages.outbound.pickScanProductLabel}
                onScanMatch={(res) => {
                  if (res.kind !== "PRODUCT") return;
                  setError(null);
                  setScannedProductId(res.product.id);
                }}
              />
              {scannedProductId ? (
                <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  ✓ {messages.outbound.pickProductVerified} ({task.product.sku})
                </p>
              ) : null}
            </div>

            <form onSubmit={handleConfirm} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="pick-qty">
                    {messages.outbound.pickQtyLabel} ({task.product.baseUom})
                  </Label>
                  <Input
                    id="pick-qty"
                    type="number"
                    min={fractional ? "0.001" : "1"}
                    max={task.remainingBaseQty}
                    step={fractional ? "any" : "1"}
                    value={pickedQty}
                    onChange={(e) => setPickedQty(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pick-notes">
                    {messages.outbound.soFieldNotes}
                  </Label>
                  <Input
                    id="pick-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    maxLength={500}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="submit"
                  size="lg"
                  disabled={busy || !scannedLocationCode || !scannedProductId}
                >
                  <CheckCircle2 className="mr-1.5 h-4 w-4" />
                  {messages.outbound.pickConfirmButton}
                </Button>
                {!scannedLocationCode || !scannedProductId ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setScannedLocationCode(task.fromLocation.code);
                      setScannedProductId(task.product.id);
                      setError(null);
                    }}
                  >
                    {messages.outbound.pickManualVerifyButton}
                  </Button>
                ) : null}
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

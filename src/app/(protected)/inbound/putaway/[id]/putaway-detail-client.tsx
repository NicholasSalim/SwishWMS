"use client";

import { useEffect, useMemo, useState } from "react";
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
import { useToast } from "@/components/ui/toast";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useSubmitLock } from "@/hooks/use-submit-lock";
import { formatDateTimeId, formatNumberId } from "@/lib/format";
import { parseStrictNonNegativeNumber } from "@/lib/numeric-input";
import { isFractionalUom } from "@/lib/uom";
import type { PutawayStatusValue } from "@/server/modules/inbound/putaway.schema";

interface PutawayDetailProps {
  task: {
    id: string;
    code: string;
    status: PutawayStatusValue;
    notes: string | null;
    warehouse: { id: string; code: string; name: string };
    grn: { id: string; code: string } | null;
    product: { id: string; sku: string; name: string; baseUom: string };
    fromLocation: { id: string; code: string; name: string };
    toLocation: { id: string; code: string; name: string } | null;
    expectedQty: number;
    putawayQty: number;
    completedBy: { employeeCode: string; fullName: string } | null;
    completedAt: string | null;
    createdAt: string;
    storageLocations: Array<{
      id: string;
      code: string;
      name: string;
      level: string;
    }>;
  };
  canExecute: boolean;
  canScan: boolean;
}

export function PutawayDetailClient({
  task,
  canExecute,
  canScan,
}: PutawayDetailProps) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const confirm = useConfirm();
  const toast = useToast();
  const isActionable =
    canExecute && (task.status === "PENDING" || task.status === "IN_PROGRESS");

  const remainingQty = Number(
    Math.max(0, task.expectedQty - task.putawayQty).toFixed(6),
  );
  const [toLocationId, setToLocationId] = useState(
    task.toLocation?.id ?? task.storageLocations[0]?.id ?? "",
  );
  const [qty, setQty] = useState(String(remainingQty));
  const [notes, setNotes] = useState("");
  const [productVerified, setProductVerified] = useState(false);
  const { submitting, run: runSubmit } = useSubmitLock();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setQty(String(remainingQty));
  }, [remainingQty]);

  const storageLocationOptions = useMemo(
    () =>
      task.storageLocations.map((loc) => ({
        value: loc.id,
        label: loc.code,
        sublabel: `${loc.name} (${loc.level})`,
        keywords: `${loc.code} ${loc.name} ${loc.level}`,
      })),
    [task.storageLocations],
  );

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    const parsedQty = parseStrictNonNegativeNumber(qty, {
      allowDecimal: isFractionalUom(task.product.baseUom),
    });
    if (parsedQty === null || parsedQty <= 0 || parsedQty > remainingQty) {
      setError(messages.inbound.putConfirmError);
      return;
    }

    const ok = await confirm({
      title: messages.inbound.putConfirmButton,
      description: messages.inbound.putConfirmPrompt.replace(
        "{code}",
        task.code,
      ),
      confirmLabel: messages.inbound.putConfirmButton,
    });
    if (!ok) return;

    await runSubmit(async (idempotencyKey) => {
      setError(null);
      try {
        const res = await fetch(`/api/v1/putaway-tasks/${task.id}/confirm`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({
            toLocationId,
            qty: parsedQty,
            notes: notes.trim() || null,
          }),
        });
        const payload = (await res.json()) as { error?: { message?: string } };
        if (!res.ok) {
          setError(payload.error?.message ?? messages.inbound.putConfirmError);
          return false;
        }
        toast.success(messages.toasts.putawayConfirmed);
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
      <div>
        <Link
          href="/inbound/putaway"
          className="mb-2 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {messages.inbound.putBackToList}
        </Link>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="font-mono text-xl font-semibold tracking-tight">
            {task.code}
          </h1>
          <Badge
            variant={
              task.status === "COMPLETED"
                ? "default"
                : task.status === "CANCELLED"
                  ? "destructive"
                  : "secondary"
            }
          >
            {messages.inbound.putStatusLabels[task.status]}
          </Badge>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {task.warehouse.code} — {task.warehouse.name}
          {task.grn ? ` · ${task.grn.code}` : ""}
        </p>
      </div>

      {task.status === "COMPLETED" ? (
        <Alert variant="success">
          {messages.inbound.putCompletedBanner}
          {task.completedAt ? ` (${formatDateTimeId(task.completedAt)})` : ""}
        </Alert>
      ) : null}

      {error ? <Alert variant="error">{error}</Alert> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4 text-sm">
            <p className="text-xs text-muted-foreground">
              {messages.inventory.colProduct}
            </p>
            <p className="mt-1 font-medium">{task.product.name}</p>
            <p className="font-mono text-xs text-muted-foreground">
              {task.product.sku}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-sm">
            <p className="text-xs text-muted-foreground">
              {messages.inbound.putColRoute}
            </p>
            <p className="mt-1 font-mono text-xs font-medium">
              {task.fromLocation.code} → {task.toLocation?.code ?? "—"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-sm">
            <p className="text-xs text-muted-foreground">
              {messages.inbound.putColQty}
            </p>
            <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
              {formatNumberId(task.expectedQty)} /{" "}
              {formatNumberId(task.putawayQty)} {task.product.baseUom}
            </p>
          </CardContent>
        </Card>
      </div>

      {isActionable && canScan ? (
        <Card>
          <CardContent className="space-y-4 p-6">
            <BarcodeScannerInput
              warehouseId={task.warehouse.id}
              expectedKind="PRODUCT"
              expectedProductId={task.product.id}
              label={messages.inbound.putScanProductLabel}
              onScanMatch={(res) => {
                if (res.kind === "PRODUCT") {
                  setProductVerified(true);
                }
              }}
            />

            {productVerified ? (
              <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-500">
                <CheckCircle2 className="h-4 w-4" />
                {messages.inbound.putProductVerified}
              </p>
            ) : null}

            <BarcodeScannerInput
              warehouseId={task.warehouse.id}
              expectedKind="LOCATION"
              expectedLocationType="STORAGE"
              label={messages.inbound.putScanLocationLabel}
              onScanMatch={(res) => {
                if (res.kind === "LOCATION") {
                  setToLocationId(res.location.id);
                }
              }}
            />
          </CardContent>
        </Card>
      ) : null}

      {isActionable ? (
        <form onSubmit={handleConfirm} className="space-y-4">
          <Card>
            <CardContent className="grid gap-4 p-6 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="toLocationId">
                  {messages.inbound.putFieldDestination}
                </Label>
                <SearchableSelect
                  id="toLocationId"
                  options={storageLocationOptions}
                  value={toLocationId}
                  onChange={setToLocationId}
                  ariaLabel={messages.inbound.putFieldDestination}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="qty">
                  {messages.inbound.putFieldQty} ({task.product.baseUom})
                </Label>
                <Input
                  id="qty"
                  type="number"
                  step={isFractionalUom(task.product.baseUom) ? "any" : "1"}
                  min={isFractionalUom(task.product.baseUom) ? "0.000001" : "1"}
                  max={remainingQty}
                  required
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="notes">{messages.inbound.delFieldNotes}</Label>
                <Input
                  id="notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          <div className="flex justify-end">
            <Button type="submit" disabled={submitting || !toLocationId}>
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              {submitting
                ? messages.common.saving
                : messages.inbound.putConfirmButton}
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

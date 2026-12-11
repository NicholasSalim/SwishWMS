"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, CheckCircle2, Printer } from "lucide-react";
import { BarcodeScannerInput } from "@/components/barcode/barcode-scanner-input";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useKeyedSubmitLock, useSubmitLock } from "@/hooks/use-submit-lock";
import { formatDateTimeId, formatNumberId } from "@/lib/format";
import { parseStrictNonNegativeNumber } from "@/lib/numeric-input";
import { isFractionalUom } from "@/lib/uom";
import {
  DISCREPANCY_TYPE_VALUES,
  type DiscrepancyStatusValue,
  type DiscrepancyTypeValue,
  type ReceivingStatusValue,
} from "@/server/modules/inbound/receiving.schema";

interface ReceivingDetailProps {
  receiving: {
    id: string;
    code: string;
    status: ReceivingStatusValue;
    notes: string | null;
    confirmedAt: string | null;
    createdAt: string;
    warehouse: { id: string; code: string; name: string };
    receivingLocation: { id: string; code: string; name: string };
    quarantineLocation: { id: string; code: string; name: string } | null;
    receivedBy: { employeeCode: string; fullName: string };
    inboundDelivery: {
      id: string;
      code: string;
      supplierDeliveryNote: string | null;
      purchaseOrder: {
        id: string;
        code: string;
        supplier: { id: string; code: string; name: string };
      };
    };
    grn: {
      id: string;
      code: string;
      confirmedAt: string;
      notes: string | null;
      confirmedBy: { employeeCode: string; fullName: string };
    } | null;
    items: Array<{
      id: string;
      purchaseOrderItemId: string;
      product: { id: string; sku: string; name: string; baseUom: string };
      expectedBaseQty: number;
      goodBaseQty: number;
      quarantineBaseQty: number;
      notes: string | null;
    }>;
    discrepancies: Array<{
      id: string;
      type: DiscrepancyTypeValue;
      status: DiscrepancyStatusValue;
      expectedQty: number;
      actualQty: number;
      description: string;
      product: { id: string; sku: string; name: string; baseUom: string };
      reportedBy: { employeeCode: string; fullName: string };
      resolvedBy: { employeeCode: string; fullName: string } | null;
      createdAt: string;
    }>;
  };
  canExecute: boolean;
  canConfirmGrn: boolean;
  canCreateDiscrepancy: boolean;
}

export function ReceivingDetailClient({
  receiving,
  canExecute,
  canConfirmGrn,
  canCreateDiscrepancy,
}: ReceivingDetailProps) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const confirm = useConfirm();
  const toast = useToast();
  const isEditable = receiving.status === "IN_PROGRESS" && canExecute;

  const [drafts, setDrafts] = useState<
    Record<string, { good: string; quarantine: string }>
  >(() => {
    const map: Record<string, { good: string; quarantine: string }> = {};
    for (const item of receiving.items) {
      map[item.purchaseOrderItemId] = {
        good: String(item.goodBaseQty),
        quarantine: String(item.quarantineBaseQty),
      };
    }
    return map;
  });

  const { busyKey: savingLineId, runFor: runSaveLine } = useKeyedSubmitLock();
  const [highlightedProductId, setHighlightedProductId] = useState<string | null>(
    null,
  );
  const [scanNotice, setScanNotice] = useState<{
    variant: "success" | "error";
    text: string;
  } | null>(null);
  const { submitting: confirming, run: runConfirmGrn } = useSubmitLock();
  const [error, setError] = useState<string | null>(null);
  const [showDiscForm, setShowDiscForm] = useState(false);
  const firstItem = receiving.items[0];
  const [discProductId, setDiscProductId] = useState(
    firstItem?.product.id ?? "",
  );
  const [discType, setDiscType] = useState<DiscrepancyTypeValue>("SHORTAGE");
  const [discExpected, setDiscExpected] = useState(
    String(firstItem?.expectedBaseQty ?? 0),
  );
  const [discActual, setDiscActual] = useState(
    String(
      firstItem ? firstItem.goodBaseQty + firstItem.quarantineBaseQty : 0,
    ),
  );
  const [discDesc, setDiscDesc] = useState("");
  const { submitting: submittingDisc, run: runSubmitDisc } = useSubmitLock();

  // Keep line drafts synchronized when server props refresh
  useEffect(() => {
    const map: Record<string, { good: string; quarantine: string }> = {};
    for (const item of receiving.items) {
      map[item.purchaseOrderItemId] = {
        good: String(item.goodBaseQty),
        quarantine: String(item.quarantineBaseQty),
      };
    }
    setDrafts(map);
  }, [receiving.items]);

  // Keep discrepancy expected/actual synced with the selected receiving line
  useEffect(() => {
    const line = receiving.items.find((i) => i.product.id === discProductId);
    if (!line) return;
    if (discType !== "WRONG_ITEM") {
      setDiscExpected(String(line.expectedBaseQty));
    }
    setDiscActual(
      String(Number((line.goodBaseQty + line.quarantineBaseQty).toFixed(6))),
    );
  }, [discProductId, discType, receiving.items]);

  const openDiscrepanciesCount = receiving.discrepancies.filter(
    (d) => d.status === "OPEN",
  ).length;

  const approvedOveragesByProduct = new Map<string, number>();
  const latestDecisionByProductType = new Map<string, DiscrepancyStatusValue>();
  for (const d of receiving.discrepancies) {
    const key = `${d.product.id}:${d.type}`;
    if (!latestDecisionByProductType.has(key)) {
      latestDecisionByProductType.set(key, d.status);
    }
    if (d.status === "APPROVED" && d.type === "EXCESS") {
      const prev = approvedOveragesByProduct.get(d.product.id) ?? 0;
      approvedOveragesByProduct.set(d.product.id, Math.max(prev, d.actualQty));
    }
  }

  const unapprovedOverageCount = receiving.items.filter((item) => {
    const receivedTotal = Number(
      (item.goodBaseQty + item.quarantineBaseQty).toFixed(6),
    );
    if (receivedTotal <= item.expectedBaseQty) return false;
    const approvedMax = approvedOveragesByProduct.get(item.product.id);
    return approvedMax === undefined || receivedTotal > approvedMax;
  }).length;

  const rejectedConflictCount = receiving.items.filter((item) => {
    const receivedTotal = Number(
      (item.goodBaseQty + item.quarantineBaseQty).toFixed(6),
    );
    if (
      latestDecisionByProductType.get(`${item.product.id}:SHORTAGE`) ===
        "REJECTED" &&
      receivedTotal < item.expectedBaseQty
    ) {
      return true;
    }
    if (
      latestDecisionByProductType.get(`${item.product.id}:DAMAGED`) ===
        "REJECTED" &&
      item.quarantineBaseQty > 0
    ) {
      return true;
    }
    if (
      latestDecisionByProductType.get(`${item.product.id}:WRONG_ITEM`) ===
        "REJECTED" &&
      receivedTotal > 0
    ) {
      return true;
    }
    return false;
  }).length;

  async function saveLine(purchaseOrderItemId: string) {
    const draft = drafts[purchaseOrderItemId];
    const lineItem = receiving.items.find(
      (i) => i.purchaseOrderItemId === purchaseOrderItemId,
    );
    if (!draft || !lineItem) return;

    const allowDecimal = isFractionalUom(lineItem.product.baseUom);
    const goodQty = parseStrictNonNegativeNumber(draft.good, { allowDecimal });
    const quarantineQty = parseStrictNonNegativeNumber(draft.quarantine, {
      allowDecimal,
    });
    if (goodQty === null || quarantineQty === null) {
      setError(messages.inbound.rcvSaveItemError);
      return;
    }

    await runSaveLine(purchaseOrderItemId, async (idempotencyKey) => {
      setError(null);
      try {
        const res = await fetch(`/api/v1/receivings/${receiving.id}/items`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({
            purchaseOrderItemId,
            goodBaseQty: goodQty,
            quarantineBaseQty: quarantineQty,
          }),
        });
        const payload = (await res.json()) as { error?: { message?: string } };
        if (!res.ok) {
          setError(payload.error?.message ?? messages.inbound.rcvSaveItemError);
          return;
        }
        toast.success(messages.toasts.receivingItemsSaved);
        router.refresh();
      } catch {
        setError(messages.common.networkError);
      }
    });
  }

  async function handleConfirmGrn() {
    const ok = await confirm({
      title: messages.inbound.rcvConfirmGrn,
      description: messages.inbound.rcvConfirmGrnPrompt.replace(
        "{code}",
        receiving.code,
      ),
      confirmLabel: messages.inbound.rcvConfirmGrn,
    });
    if (!ok) return;

    await runConfirmGrn(async (idempotencyKey) => {
      setError(null);
      try {
        const res = await fetch(
          `/api/v1/receivings/${receiving.id}/confirm-grn`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": idempotencyKey,
            },
            body: JSON.stringify({}),
          },
        );
        const payload = (await res.json()) as { error?: { message?: string } };
        if (!res.ok) {
          setError(payload.error?.message ?? messages.inbound.rcvConfirmError);
          return false;
        }
        toast.success(messages.toasts.grnConfirmed);
        router.refresh();
        return true;
      } catch {
        setError(messages.common.networkError);
        return false;
      }
    });
  }

  const selectedDiscProduct = receiving.items.find(
    (i) => i.product.id === discProductId,
  )?.product;
  const discAllowDecimal = isFractionalUom(
    selectedDiscProduct?.baseUom ?? "PCS",
  );

  async function handleSubmitDiscrepancy(e: React.FormEvent) {
    e.preventDefault();
    const expectedNum = parseStrictNonNegativeNumber(discExpected, {
      allowDecimal: discAllowDecimal,
    });
    const actualNum = parseStrictNonNegativeNumber(discActual, {
      allowDecimal: discAllowDecimal,
    });
    if (expectedNum === null || actualNum === null) {
      setError(messages.inbound.discCreateError);
      return;
    }

    if (discType === "SHORTAGE" && actualNum >= expectedNum) {
      setError(messages.inbound.discInvalidShortage);
      return;
    }
    if (discType === "EXCESS" && actualNum <= expectedNum) {
      setError(messages.inbound.discInvalidExcess);
      return;
    }
    if (discType === "DAMAGED" && actualNum > expectedNum) {
      setError(messages.inbound.discInvalidDamaged);
      return;
    }
    if (discType === "WRONG_ITEM" && actualNum <= 0) {
      setError(messages.inbound.discInvalidWrongItem);
      return;
    }
    if (discType === "SHORTAGE" || discType === "EXCESS") {
      const opposite = discType === "SHORTAGE" ? "EXCESS" : "SHORTAGE";
      const hasOpposite = receiving.discrepancies.some(
        (d) =>
          d.product.id === discProductId &&
          d.type === opposite &&
          (d.status === "OPEN" || d.status === "APPROVED"),
      );
      if (hasOpposite) {
        setError(messages.inbound.discConflictOpposite);
        return;
      }
    }

    await runSubmitDisc(async (idempotencyKey) => {
      setError(null);
      try {
        const res = await fetch("/api/v1/discrepancies", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({
            receivingId: receiving.id,
            productId: discProductId,
            type: discType,
            expectedQty: expectedNum,
            actualQty: actualNum,
            description: discDesc,
          }),
        });
        const payload = (await res.json()) as { error?: { message?: string } };
        if (!res.ok) {
          setError(payload.error?.message ?? messages.inbound.discCreateError);
          return false;
        }
        setDiscDesc("");
        setShowDiscForm(false);
        toast.success(messages.toasts.discrepancyReported);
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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between print:hidden">
        <div>
          <Link
            href="/inbound/receiving"
            className="mb-2 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {messages.inbound.rcvBackToList}
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-xl font-semibold tracking-tight">
              {receiving.code}
            </h1>
            <Badge
              variant={
                receiving.status === "CONFIRMED"
                  ? "default"
                  : receiving.status === "CANCELLED"
                    ? "destructive"
                    : "secondary"
              }
            >
              {messages.inbound.rcvStatusLabels[receiving.status]}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {receiving.warehouse.code} · {receiving.inboundDelivery.code} ·{" "}
            {receiving.inboundDelivery.purchaseOrder.code} (
            {receiving.inboundDelivery.purchaseOrder.supplier.name})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {receiving.status === "IN_PROGRESS" && canCreateDiscrepancy ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowDiscForm((prev) => !prev)}
            >
              <AlertTriangle className="mr-1.5 h-4 w-4" />
              {messages.inbound.rcvReportDiscrepancy}
            </Button>
          ) : null}

          {receiving.status === "IN_PROGRESS" && canConfirmGrn ? (
            <Button
              type="button"
              size="sm"
              disabled={
                confirming ||
                openDiscrepanciesCount > 0 ||
                unapprovedOverageCount > 0 ||
                rejectedConflictCount > 0
              }
              onClick={handleConfirmGrn}
            >
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              {messages.inbound.rcvConfirmGrn}
            </Button>
          ) : null}

          {receiving.grn ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.print()}
            >
              <Printer className="mr-1.5 h-4 w-4" />
              {messages.inbound.rcvPrintGrn}
            </Button>
          ) : null}
        </div>
      </div>

      {receiving.grn ? (
        <Alert variant="success">
          {messages.inbound.rcvGrnConfirmedBanner.replace(
            "{grnCode}",
            receiving.grn.code,
          )}{" "}
          ({formatDateTimeId(receiving.grn.confirmedAt)} ·{" "}
          {receiving.grn.confirmedBy.fullName})
        </Alert>
      ) : null}

      {openDiscrepanciesCount > 0 ? (
        <Alert variant="error">
          {messages.inbound.rcvOpenDiscrepancyWarning.replace(
            "{count}",
            String(openDiscrepanciesCount),
          )}
        </Alert>
      ) : null}

      {receiving.status === "IN_PROGRESS" && unapprovedOverageCount > 0 ? (
        <Alert variant="error">
          {messages.inbound.rcvOverageApprovalWarning.replace(
            "{count}",
            String(unapprovedOverageCount),
          )}
        </Alert>
      ) : null}

      {receiving.status === "IN_PROGRESS" && rejectedConflictCount > 0 ? (
        <Alert variant="error">
          {messages.inbound.rcvRejectedDiscrepancyWarning.replace(
            "{count}",
            String(rejectedConflictCount),
          )}
        </Alert>
      ) : null}

      {error ? <Alert variant="error">{error}</Alert> : null}

      {isEditable ? (
        <Card className="print:hidden">
          <CardContent className="space-y-2.5 p-4">
            <BarcodeScannerInput
              warehouseId={receiving.warehouse.id}
              expectedKind="PRODUCT"
              label={messages.inbound.putScanProductLabel}
              onScanMatch={(res) => {
                if (res.kind !== "PRODUCT") return;
                const matchedLine = receiving.items.find(
                  (i) => i.product.id === res.product.id,
                );
                if (!matchedLine) {
                  setHighlightedProductId(null);
                  setScanNotice({
                    variant: "error",
                    text: messages.inbound.scanProductLineNotFound.replace(
                      "{sku}",
                      res.product.sku,
                    ),
                  });
                  return;
                }
                setHighlightedProductId(matchedLine.product.id);
                setScanNotice({
                  variant: "success",
                  text: messages.inbound.scanProductLineMatched.replace(
                    "{sku}",
                    res.product.sku,
                  ),
                });
              }}
            />
            {scanNotice ? (
              <Alert variant={scanNotice.variant}>{scanNotice.text}</Alert>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {showDiscForm && receiving.status === "IN_PROGRESS" ? (
        <Card className="print:hidden">
          <CardHeader className="pb-3">
            <CardTitle>{messages.inbound.rcvReportDiscrepancy}</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={handleSubmitDiscrepancy}
              className="grid grid-cols-1 gap-4 sm:grid-cols-2"
            >
              <div className="space-y-1.5">
                <Label>{messages.inbound.poFieldProduct}</Label>
                <select
                  value={discProductId}
                  onChange={(e) => setDiscProductId(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-input-bg px-3 text-sm"
                >
                  {receiving.items.map((item) => (
                    <option key={item.product.id} value={item.product.id}>
                      {item.product.sku} — {item.product.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>{messages.inbound.discFieldType}</Label>
                <select
                  value={discType}
                  onChange={(e) =>
                    setDiscType(e.target.value as DiscrepancyTypeValue)
                  }
                  className="h-9 w-full rounded-md border border-input bg-input-bg px-3 text-sm"
                >
                  {DISCREPANCY_TYPE_VALUES.map((t) => (
                    <option key={t} value={t}>
                      {messages.inbound.discTypeLabels[t]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>{messages.inbound.discFieldExpected}</Label>
                <Input
                  type="number"
                  step={discAllowDecimal ? "any" : "1"}
                  min="0"
                  required
                  readOnly={discType !== "WRONG_ITEM"}
                  className={
                    discType !== "WRONG_ITEM"
                      ? "bg-muted text-muted-foreground"
                      : undefined
                  }
                  value={discExpected}
                  onChange={(e) => setDiscExpected(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{messages.inbound.discFieldActual}</Label>
                <Input
                  type="number"
                  step={discAllowDecimal ? "any" : "1"}
                  min="0"
                  required
                  value={discActual}
                  onChange={(e) => setDiscActual(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>{messages.inbound.discFieldDescription}</Label>
                <Input
                  required
                  minLength={3}
                  value={discDesc}
                  onChange={(e) => setDiscDesc(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowDiscForm(false)}
                >
                  {messages.common.cancel}
                </Button>
                <Button type="submit" size="sm" disabled={submittingDisc}>
                  {submittingDisc
                    ? messages.common.saving
                    : messages.inbound.discSubmitReport}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4 text-sm">
            <p className="text-xs text-muted-foreground">
              {messages.inbound.rcvColLocation}
            </p>
            <p className="mt-1 font-mono text-xs font-medium">
              {receiving.receivingLocation.code} —{" "}
              {receiving.receivingLocation.name}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-sm">
            <p className="text-xs text-muted-foreground">
              {messages.inbound.rcvFieldQuarantine}
            </p>
            <p className="mt-1 font-mono text-xs font-medium">
              {receiving.quarantineLocation
                ? `${receiving.quarantineLocation.code} — ${receiving.quarantineLocation.name}`
                : "—"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 text-sm">
            <p className="text-xs text-muted-foreground">
              {messages.inbound.poCreatedBy}
            </p>
            <p className="mt-1 font-medium">
              {receiving.receivedBy.fullName} ({receiving.receivedBy.employeeCode})
            </p>
          </CardContent>
        </Card>
      </div>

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
                  {messages.inbound.rcvColExpected}
                </th>
                <th className="px-4 py-3 text-right">
                  {messages.inbound.rcvColGoodQty}
                </th>
                <th className="px-4 py-3 text-right">
                  {messages.inbound.rcvColQuarantineQty}
                </th>
                {isEditable ? (
                  <th className="px-4 py-3 text-right print:hidden">
                    {messages.inbound.delColActions}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {receiving.items.map((item) => {
                const draft = drafts[item.purchaseOrderItemId] ?? {
                  good: String(item.goodBaseQty),
                  quarantine: String(item.quarantineBaseQty),
                };
                const savedTotal = item.goodBaseQty + item.quarantineBaseQty;
                const diff = Number((savedTotal - item.expectedBaseQty).toFixed(6));
                const approvedMax = approvedOveragesByProduct.get(
                  item.product.id,
                );
                const isOverageApproved =
                  diff > 0 &&
                  approvedMax !== undefined &&
                  savedTotal <= approvedMax;
                return (
                  <tr
                    key={item.id}
                    className={
                      highlightedProductId === item.product.id
                        ? "bg-accent/60"
                        : undefined
                    }
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground">
                        {item.product.name}
                      </div>
                      <div className="font-mono text-xs text-muted-foreground">
                        {item.product.sku} · {item.product.baseUom}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-muted-foreground">
                      <div>{formatNumberId(item.expectedBaseQty)}</div>
                      {diff > 0 ? (
                        <Badge
                          variant={isOverageApproved ? "secondary" : "destructive"}
                          className="mt-1 font-mono text-[10px]"
                        >
                          +{formatNumberId(diff)}{" "}
                          {isOverageApproved
                            ? messages.inbound.rcvVarianceApproved
                            : messages.inbound.rcvVarianceOverage}
                        </Badge>
                      ) : savedTotal > 0 && diff < 0 ? (
                        <Badge
                          variant="outline"
                          className="mt-1 font-mono text-[10px]"
                        >
                          {formatNumberId(diff)}{" "}
                          {messages.inbound.rcvVariancePartial}
                        </Badge>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {isEditable ? (
                        <Input
                          type="number"
                          step={isFractionalUom(item.product.baseUom) ? "any" : "1"}
                          min="0"
                          value={draft.good}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [item.purchaseOrderItemId]: {
                                ...draft,
                                good: e.target.value,
                              },
                            }))
                          }
                          className="ml-auto h-8 w-24 text-right font-mono"
                        />
                      ) : (
                        <span className="font-mono tabular-nums">
                          {formatNumberId(item.goodBaseQty)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {isEditable ? (
                        <Input
                          type="number"
                          step={isFractionalUom(item.product.baseUom) ? "any" : "1"}
                          min="0"
                          disabled={!receiving.quarantineLocation}
                          value={draft.quarantine}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [item.purchaseOrderItemId]: {
                                ...draft,
                                quarantine: e.target.value,
                              },
                            }))
                          }
                          className="ml-auto h-8 w-24 text-right font-mono"
                        />
                      ) : (
                        <span className="font-mono tabular-nums">
                          {formatNumberId(item.quarantineBaseQty)}
                        </span>
                      )}
                    </td>
                    {isEditable ? (
                      <td className="px-4 py-3 text-right print:hidden">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={savingLineId === item.purchaseOrderItemId}
                          onClick={() => void saveLine(item.purchaseOrderItemId)}
                        >
                          {savingLineId === item.purchaseOrderItemId
                            ? messages.common.saving
                            : messages.inbound.rcvSaveLine}
                        </Button>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {receiving.discrepancies.length > 0 ? (
        <Card className="overflow-hidden">
          <CardHeader className="pb-3">
            <CardTitle>{messages.inbound.discTitle}</CardTitle>
          </CardHeader>
          <div className="divide-y divide-border">
            {receiving.discrepancies.map((d) => (
              <div
                key={d.id}
                className="flex flex-col gap-1 px-6 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">
                      {messages.inbound.discTypeLabels[d.type]}
                    </Badge>
                    <Badge
                      variant={
                        d.status === "APPROVED"
                          ? "default"
                          : d.status === "REJECTED"
                            ? "destructive"
                            : "secondary"
                      }
                    >
                      {messages.inbound.discStatusLabels[d.status]}
                    </Badge>
                    <span className="font-mono text-xs">{d.product.sku}</span>
                  </div>
                  <p className="mt-1 text-sm text-foreground">{d.description}</p>
                </div>
                <div className="text-xs text-muted-foreground sm:text-right">
                  <div>
                    {formatNumberId(d.expectedQty)} →{" "}
                    {formatNumberId(d.actualQty)} {d.product.baseUom}
                  </div>
                  <div>{d.reportedBy.fullName}</div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );
}

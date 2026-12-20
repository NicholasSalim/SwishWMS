"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Printer,
  XCircle,
} from "lucide-react";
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
        status?: string;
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
      actualProductName: string | null;
      description: string;
      product: { id: string; sku: string; name: string; baseUom: string };
      reportedBy: { employeeCode: string; fullName: string };
      resolvedBy: { employeeCode: string; fullName: string } | null;
      createdAt: string;
    }>;
  };
  canExecute: boolean;
  canScan: boolean;
  canConfirmGrn: boolean;
  canReverseGrn: boolean;
  canCreateDiscrepancy: boolean;
  canManageDelivery: boolean;
  catalogProducts: Array<{ id: string; sku: string; name: string }>;
}

export function ReceivingDetailClient({
  receiving,
  canExecute,
  canScan,
  canConfirmGrn,
  canReverseGrn,
  canCreateDiscrepancy,
  canManageDelivery,
  catalogProducts,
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
  const [verifiedProductIds, setVerifiedProductIds] = useState<Set<string>>(
    () =>
      new Set(
        receiving.items
          .filter((i) => i.goodBaseQty > 0 || i.quarantineBaseQty > 0)
          .map((i) => i.product.id),
      ),
  );
  const [highlightedProductId, setHighlightedProductId] = useState<string | null>(
    null,
  );
  const [scanNotice, setScanNotice] = useState<{
    variant: "success" | "error";
    text: string;
  } | null>(null);
  const { submitting: confirming, run: runConfirmGrn } = useSubmitLock();
  const { submitting: cancelling, run: runCancelReceiving } = useSubmitLock();
  const { submitting: reversingGrn, run: runReverseGrn } = useSubmitLock();
  const [showReverseForm, setShowReverseForm] = useState(false);
  const [reverseReason, setReverseReason] = useState("");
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
  const [discActualProductName, setDiscActualProductName] = useState("");
  const [discActualCatalogId, setDiscActualCatalogId] = useState("");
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
    setDiscExpected(String(line.expectedBaseQty));
    const savedTotal = Number((line.goodBaseQty + line.quarantineBaseQty).toFixed(6));
    setDiscActual(
      discType === "DAMAGED"
        ? String(
            line.quarantineBaseQty > 0
              ? Number(line.quarantineBaseQty.toFixed(6))
              : 1,
          )
        : discType === "WRONG_ITEM"
          ? String(savedTotal > 0 ? savedTotal : 1)
          : String(savedTotal),
    );
  }, [discProductId, discType, receiving.items]);

  const openDiscrepanciesCount = receiving.discrepancies.filter(
    (d) => d.status === "OPEN",
  ).length;

  const latestDecisionByProductType = new Map<
    string,
    { status: DiscrepancyStatusValue; actualQty: number }
  >();
  for (const d of receiving.discrepancies) {
    const key = `${d.product.id}:${d.type}`;
    if (!latestDecisionByProductType.has(key)) {
      latestDecisionByProductType.set(key, {
        status: d.status,
        actualQty: d.actualQty,
      });
    }
  }

  function inferDiscrepancyType(item: ReceivingDetailProps["receiving"]["items"][number]): DiscrepancyTypeValue {
    const total = Number((item.goodBaseQty + item.quarantineBaseQty).toFixed(6));
    if (total > item.expectedBaseQty) return "EXCESS";
    if (item.quarantineBaseQty > 0) return "DAMAGED";
    return "SHORTAGE";
  }

  function findDefaultDiscrepancyLine() {
    const overageLine = receiving.items.find((item) => {
      const receivedTotal = Number(
        (item.goodBaseQty + item.quarantineBaseQty).toFixed(6),
      );
      if (receivedTotal <= item.expectedBaseQty) return false;
      const latestExcess = latestDecisionByProductType.get(
        `${item.product.id}:EXCESS`,
      );
      return (
        !latestExcess ||
        latestExcess.status !== "APPROVED" ||
        Math.abs(receivedTotal - latestExcess.actualQty) > 0.000001
      );
    });
    if (overageLine) return overageLine;

    const varianceLine = receiving.items.find((item) => {
      const receivedTotal = Number(
        (item.goodBaseQty + item.quarantineBaseQty).toFixed(6),
      );
      return receivedTotal !== item.expectedBaseQty || item.quarantineBaseQty > 0;
    });
    return varianceLine ?? receiving.items[0];
  }

  function openDiscrepancyForm() {
    if (showDiscForm) {
      setShowDiscForm(false);
      return;
    }
    const targetLine = findDefaultDiscrepancyLine();
    if (targetLine) {
      setDiscProductId(targetLine.product.id);
      setDiscType(inferDiscrepancyType(targetLine));
    }
    setShowDiscForm(true);
  }

  const unapprovedOverageCount = receiving.items.filter((item) => {
    const receivedTotal = Number(
      (item.goodBaseQty + item.quarantineBaseQty).toFixed(6),
    );
    if (receivedTotal <= item.expectedBaseQty) return false;
    const latestExcess = latestDecisionByProductType.get(
      `${item.product.id}:EXCESS`,
    );
    return (
      !latestExcess ||
      latestExcess.status !== "APPROVED" ||
      Math.abs(receivedTotal - latestExcess.actualQty) > 0.000001
    );
  }).length;

  const rejectedConflictCount = receiving.items.filter((item) => {
    const receivedTotal = Number(
      (item.goodBaseQty + item.quarantineBaseQty).toFixed(6),
    );
    if (
      latestDecisionByProductType.get(`${item.product.id}:SHORTAGE`)?.status ===
        "REJECTED" &&
      receivedTotal < item.expectedBaseQty
    ) {
      return true;
    }
    if (
      latestDecisionByProductType.get(`${item.product.id}:DAMAGED`)?.status ===
        "REJECTED" &&
      item.quarantineBaseQty > 0
    ) {
      return true;
    }
    if (
      latestDecisionByProductType.get(`${item.product.id}:WRONG_ITEM`)
        ?.status === "REJECTED" &&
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
      toast.error(messages.inbound.rcvSaveItemError);
      return;
    }

    await runSaveLine(purchaseOrderItemId, async (idempotencyKey) => {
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
          toast.error(payload.error?.message ?? messages.inbound.rcvSaveItemError);
          return;
        }
        toast.success(messages.toasts.receivingItemsSaved);
        router.refresh();
      } catch {
        toast.error(messages.common.networkError);
      }
    });
  }

  function isLineUnsaved(
    item: ReceivingDetailProps["receiving"]["items"][number],
  ): boolean {
    const draft = drafts[item.purchaseOrderItemId];
    if (!draft) return false;
    const allowDecimal = isFractionalUom(item.product.baseUom);
    const parsedGood = parseStrictNonNegativeNumber(draft.good, {
      allowDecimal,
    });
    const parsedQuarantine = parseStrictNonNegativeNumber(draft.quarantine, {
      allowDecimal,
    });
    if (parsedGood === null || parsedQuarantine === null) {
      return true;
    }
    return (
      Math.abs(parsedGood - item.goodBaseQty) > 0.000001 ||
      Math.abs(parsedQuarantine - item.quarantineBaseQty) > 0.000001
    );
  }

  const unsavedLineCount = isEditable
    ? receiving.items.filter(isLineUnsaved).length
    : 0;

  async function handleConfirmGrn() {
    if (unsavedLineCount > 0) {
      toast.warning(
        messages.inbound.rcvUnsavedChangesWarning.replace(
          "{count}",
          String(unsavedLineCount),
        ),
      );
      return;
    }

    const totalCount = receiving.items.length;
    const zeroReceivedCount = receiving.items.filter(
      (i) => i.goodBaseQty + i.quarantineBaseQty <= 0.000001,
    ).length;
    const underExpectedCount = receiving.items.filter(
      (i) => i.expectedBaseQty - (i.goodBaseQty + i.quarantineBaseQty) > 0.000001,
    ).length;
    const partialOnlyCount = Math.max(0, underExpectedCount - zeroReceivedCount);

    const poCode = receiving.inboundDelivery.purchaseOrder.code;
    const description =
      zeroReceivedCount > 0 && partialOnlyCount > 0
        ? messages.inbound.rcvConfirmGrnPartialMixedPrompt
            .replace("{code}", receiving.code)
            .replace("{zeroCount}", String(zeroReceivedCount))
            .replace("{partialCount}", String(partialOnlyCount))
            .replace("{totalCount}", String(totalCount))
            .replace("{poCode}", poCode)
        : zeroReceivedCount > 0
          ? messages.inbound.rcvConfirmGrnPartialZeroPrompt
              .replace("{code}", receiving.code)
              .replace("{zeroCount}", String(zeroReceivedCount))
              .replace("{totalCount}", String(totalCount))
              .replace("{poCode}", poCode)
          : underExpectedCount > 0
            ? messages.inbound.rcvConfirmGrnPartialUnderPrompt
                .replace("{code}", receiving.code)
                .replace("{underCount}", String(underExpectedCount))
                .replace("{totalCount}", String(totalCount))
                .replace("{poCode}", poCode)
            : messages.inbound.rcvConfirmGrnPrompt.replace(
                "{code}",
                receiving.code,
              );

    const ok = await confirm({
      title: messages.inbound.rcvConfirmGrn,
      description,
      confirmLabel: messages.inbound.rcvConfirmGrn,
    });
    if (!ok) return;

    await runConfirmGrn(async (idempotencyKey) => {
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
          toast.error(payload.error?.message ?? messages.inbound.rcvConfirmError);
          return false;
        }
        toast.success(messages.toasts.grnConfirmed);
        router.refresh();
        return true;
      } catch {
        toast.error(messages.common.networkError);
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
      toast.error(messages.inbound.discCreateError);
      return;
    }

    if (discType === "SHORTAGE" && actualNum >= expectedNum) {
      toast.error(messages.inbound.discInvalidShortage);
      return;
    }
    if (discType === "EXCESS" && actualNum <= expectedNum) {
      toast.error(messages.inbound.discInvalidExcess);
      return;
    }
    if (discType === "DAMAGED" && (actualNum <= 0 || actualNum > expectedNum)) {
      toast.error(messages.inbound.discInvalidDamaged);
      return;
    }
    if (discType === "WRONG_ITEM") {
      if (actualNum <= 0) {
        toast.error(messages.inbound.discInvalidWrongItem);
        return;
      }
      const trimmedActualProduct = discActualProductName.trim();
      if (trimmedActualProduct.length < 2) {
        toast.error(messages.inbound.discInvalidWrongItemProduct);
        return;
      }
      if (selectedDiscProduct) {
        const lowerActual = trimmedActualProduct.toLowerCase();
        const expectedSku = selectedDiscProduct.sku.trim().toLowerCase();
        const expectedName = selectedDiscProduct.name.trim().toLowerCase();
        if (
          lowerActual === expectedSku ||
          lowerActual === expectedName ||
          lowerActual === `${expectedSku} — ${expectedName}`
        ) {
          toast.error(messages.inbound.discInvalidWrongItemSameProduct);
          return;
        }
      }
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
        toast.error(messages.inbound.discConflictOpposite);
        return;
      }
    }

    await runSubmitDisc(async (idempotencyKey) => {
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
            actualProductName:
              discType === "WRONG_ITEM"
                ? discActualProductName.trim()
                : undefined,
            description: discDesc,
          }),
        });
        const payload = (await res.json()) as { error?: { message?: string } };
        if (!res.ok) {
          toast.error(payload.error?.message ?? messages.inbound.discCreateError);
          return false;
        }
        setDiscDesc("");
        setDiscActualProductName("");
        setDiscActualCatalogId("");
        setShowDiscForm(false);
        toast.success(messages.toasts.discrepancyReported);
        router.refresh();
        return true;
      } catch {
        toast.error(messages.common.networkError);
        return false;
      }
    });
  }

  async function handleCancelReceiving() {
    const ok = await confirm({
      title: messages.inbound.rcvCancel,
      description: messages.inbound.rcvCancelPrompt.replace(
        "{code}",
        receiving.code,
      ),
      confirmLabel: messages.inbound.rcvCancel,
      destructive: true,
    });
    if (!ok) return;

    await runCancelReceiving(async () => {
      try {
        const res = await fetch(`/api/v1/receivings/${receiving.id}/cancel`, {
          method: "POST",
          headers: { "Idempotency-Key": crypto.randomUUID() },
        });
        const json = await res.json();
        if (!res.ok) {
          toast.error(json?.error?.message ?? messages.inbound.rcvCancelError);
          return false;
        }
        toast.success(messages.inbound.rcvCancelSuccess);
        router.refresh();
        return true;
      } catch {
        toast.error(messages.common.networkError);
        return false;
      }
    });
  }

  async function handleReverseGrn(e: React.FormEvent) {
    e.preventDefault();
    if (!receiving.grn) return;
    const trimmed = reverseReason.trim();
    if (trimmed.length < 3) {
      toast.error(messages.inbound.rcvReverseGrnError);
      return;
    }

    const ok = await confirm({
      title: messages.inbound.rcvReverseGrn,
      description: messages.inbound.rcvReverseGrnPrompt.replace(
        "{grnCode}",
        receiving.grn.code,
      ),
      confirmLabel: messages.inbound.rcvReverseGrnSubmit,
      destructive: true,
    });
    if (!ok) return;

    await runReverseGrn(async (idempotencyKey) => {
      try {
        const res = await fetch(
          `/api/v1/receivings/${receiving.id}/reverse-grn`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": idempotencyKey,
            },
            body: JSON.stringify({ reason: trimmed }),
          },
        );
        const json = await res.json();
        if (!res.ok) {
          toast.error(
            json?.error?.message ?? messages.inbound.rcvReverseGrnError,
          );
          return false;
        }
        toast.success(messages.inbound.rcvReverseGrnSuccess);
        setShowReverseForm(false);
        setReverseReason("");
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
              onClick={openDiscrepancyForm}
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

          {receiving.status === "IN_PROGRESS" &&
          (canExecute || canManageDelivery) ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={cancelling || confirming}
              onClick={handleCancelReceiving}
            >
              <XCircle className="mr-1.5 h-4 w-4 text-destructive" />
              {messages.inbound.rcvCancel}
            </Button>
          ) : null}

          {receiving.status === "CONFIRMED" &&
          receiving.grn &&
          canReverseGrn ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={reversingGrn}
              onClick={() => setShowReverseForm((prev) => !prev)}
            >
              <XCircle className="mr-1.5 h-4 w-4 text-destructive" />
              {messages.inbound.rcvReverseGrn}
            </Button>
          ) : null}

          {receiving.status === "CONFIRMED" && receiving.grn ? (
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

      {showReverseForm &&
      receiving.status === "CONFIRMED" &&
      receiving.grn &&
      canReverseGrn ? (
        <Card className="border-destructive/40 print:hidden">
          <CardContent className="p-4">
            <form onSubmit={handleReverseGrn} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="reverse-grn-reason">
                  {messages.inbound.rcvReverseGrnReasonLabel}
                </Label>
                <Input
                  id="reverse-grn-reason"
                  required
                  minLength={3}
                  maxLength={500}
                  value={reverseReason}
                  onChange={(e) => setReverseReason(e.target.value)}
                  placeholder={messages.inbound.rcvReverseGrnReasonPlaceholder}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="submit"
                  variant="destructive"
                  size="sm"
                  disabled={reversingGrn}
                >
                  {messages.inbound.rcvReverseGrnSubmit}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setShowReverseForm(false);
                    setReverseReason("");
                  }}
                >
                  {messages.common.cancel}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {receiving.grn && receiving.status === "CONFIRMED" ? (
        <Alert variant="success">
          {messages.inbound.rcvGrnConfirmedBanner.replace(
            "{grnCode}",
            receiving.grn.code,
          )}{" "}
          ({formatDateTimeId(receiving.grn.confirmedAt)} ·{" "}
          {receiving.grn.confirmedBy.fullName})
        </Alert>
      ) : null}

      {receiving.grn && receiving.status === "CANCELLED" ? (
        <Alert variant="default">
          {messages.inbound.rcvGrnReversedBanner.replace(
            "{grnCode}",
            receiving.grn.code,
          )}
        </Alert>
      ) : null}

      {receiving.status === "CONFIRMED" &&
      receiving.grn &&
      receiving.inboundDelivery.purchaseOrder.status === "PARTIALLY_RECEIVED" ? (
        <Alert variant="default">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {messages.inbound.rcvGrnPartialNotice.replace(
                "{poCode}",
                receiving.inboundDelivery.purchaseOrder.code,
              )}
            </span>
            {canManageDelivery ? (
              <Link
                href={`/inbound/deliveries/new?poId=${receiving.inboundDelivery.purchaseOrder.id}`}
                className="inline-flex h-8 items-center rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent print:hidden"
              >
                {messages.inbound.delRegisterNextDelivery}
              </Link>
            ) : null}
          </div>
        </Alert>
      ) : null}

      {receiving.status === "IN_PROGRESS" && openDiscrepanciesCount > 0 ? (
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


      {isEditable && canScan ? (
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
                setVerifiedProductIds((prev) => {
                  const next = new Set(prev);
                  next.add(matchedLine.product.id);
                  return next;
                });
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
                  onChange={(e) => {
                    const nextProductId = e.target.value;
                    setDiscProductId(nextProductId);
                    if (discActualCatalogId === nextProductId) {
                      setDiscActualCatalogId("");
                      setDiscActualProductName("");
                    }
                    const nextLine = receiving.items.find(
                      (i) => i.product.id === nextProductId,
                    );
                    if (nextLine && discType !== "WRONG_ITEM") {
                      setDiscType(inferDiscrepancyType(nextLine));
                    }
                  }}
                  className="h-9 w-full rounded-md border border-input bg-input-bg px-3 text-sm"
                >
                  {receiving.items.map((i) => (
                    <option key={i.product.id} value={i.product.id}>
                      {i.product.sku} — {i.product.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>{messages.inbound.discFieldType}</Label>
                <select
                  value={discType}
                  onChange={(e) => {
                    const nextType = e.target.value as DiscrepancyTypeValue;
                    setDiscType(nextType);
                    if (nextType !== "WRONG_ITEM") {
                      setDiscActualCatalogId("");
                      setDiscActualProductName("");
                    }
                  }}
                  className="h-9 w-full rounded-md border border-input bg-input-bg px-3 text-sm"
                >
                  {DISCREPANCY_TYPE_VALUES.map((t) => (
                    <option key={t} value={t}>
                      {messages.inbound.discTypeLabels[t]}
                    </option>
                  ))}
                </select>
              </div>
              {discType === "WRONG_ITEM" ? (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="disc-actual-catalog">
                      {messages.inbound.discFieldCatalogQuickPick}
                    </Label>
                    <select
                      id="disc-actual-catalog"
                      value={discActualCatalogId}
                      onChange={(e) => {
                        const pickedId = e.target.value;
                        setDiscActualCatalogId(pickedId);
                        if (!pickedId) return;
                        const picked = catalogProducts.find(
                          (p) => p.id === pickedId,
                        );
                        if (picked) {
                          setDiscActualProductName(
                            `${picked.sku} — ${picked.name}`,
                          );
                        }
                      }}
                      className="h-9 w-full rounded-md border border-input bg-input-bg px-3 text-sm"
                    >
                      <option value="">
                        {messages.inbound.discCatalogQuickPickNone}
                      </option>
                      {catalogProducts
                        .filter((p) => p.id !== discProductId)
                        .map((prod) => (
                          <option key={prod.id} value={prod.id}>
                            {prod.sku} — {prod.name}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="disc-actual-product-name">
                      {messages.inbound.discFieldActualProduct}
                    </Label>
                    <Input
                      id="disc-actual-product-name"
                      required
                      minLength={2}
                      maxLength={200}
                      placeholder={
                        messages.inbound.discFieldActualProductPlaceholder
                      }
                      value={discActualProductName}
                      onChange={(e) => {
                        setDiscActualProductName(e.target.value);
                        if (discActualCatalogId) {
                          setDiscActualCatalogId("");
                        }
                      }}
                    />
                  </div>
                </>
              ) : null}
              <div className="space-y-1.5">
                <Label>{messages.inbound.discFieldExpected}</Label>
                <Input
                  type="number"
                  step={discAllowDecimal ? "any" : "1"}
                  min="0"
                  required
                  readOnly
                  className="bg-muted text-muted-foreground"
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
                  onClick={() => {
                    setShowDiscForm(false);
                    setDiscActualCatalogId("");
                    setDiscActualProductName("");
                  }}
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
                const latestExcess = latestDecisionByProductType.get(
                  `${item.product.id}:EXCESS`,
                );
                const isOverageApproved =
                  diff > 0 &&
                  latestExcess?.status === "APPROVED" &&
                  Math.abs(savedTotal - latestExcess.actualQty) <= 0.000001;
                const isVerified = verifiedProductIds.has(item.product.id);
                const lineUnsaved = isEditable && isLineUnsaved(item);
                return (
                  <tr
                    key={item.id}
                    className={
                      highlightedProductId === item.product.id
                        ? "bg-accent/60"
                        : lineUnsaved
                          ? "bg-amber-500/5"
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
                        <div className="flex items-center justify-end gap-1.5">
                          {isVerified ? (
                            <Badge variant="default" className="text-[10px]">
                              {messages.inbound.rcvVerifiedBadge}
                            </Badge>
                          ) : (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setVerifiedProductIds((prev) => {
                                  const next = new Set(prev);
                                  next.add(item.product.id);
                                  return next;
                                })
                              }
                            >
                              {messages.inbound.rcvVerifyManual}
                            </Button>
                          )}
                          {lineUnsaved ? (
                            <Badge variant="outline" className="text-[10px]">
                              {messages.inbound.rcvUnsavedBadge}
                            </Badge>
                          ) : null}
                          <Button
                            type="button"
                            variant={lineUnsaved ? "default" : "outline"}
                            size="sm"
                            disabled={
                              !isVerified ||
                              savingLineId === item.purchaseOrderItemId
                            }
                            title={
                              !isVerified
                                ? messages.inbound.rcvVerifyFirstHint
                                : undefined
                            }
                            onClick={() => void saveLine(item.purchaseOrderItemId)}
                          >
                            {savingLineId === item.purchaseOrderItemId
                              ? messages.common.saving
                              : messages.inbound.rcvSaveLine}
                          </Button>
                        </div>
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
                  {d.actualProductName ? (
                    <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                      {messages.inbound.discActualReceivedLabel}:{" "}
                      {d.actualProductName}
                    </p>
                  ) : null}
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

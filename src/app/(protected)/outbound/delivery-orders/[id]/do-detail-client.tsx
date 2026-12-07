"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Box,
  CheckCircle2,
  ClipboardCheck,
  Printer,
  Truck,
  XCircle,
} from "lucide-react";
import { BarcodeScannerInput } from "@/components/barcode/barcode-scanner-input";
import { BarcodeSvg } from "@/components/barcode/barcode-svg";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { useSubmitLock } from "@/hooks/use-submit-lock";
import { formatDateTimeId, formatNumberId } from "@/lib/format";
import { isFractionalUom } from "@/lib/uom";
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
  const confirm = useConfirm();
  const toast = useToast();
  const { submitting: busy, run: runLock } = useSubmitLock();
  const [error, setError] = useState<string | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);

  // Checking quantities state (never pre-fill unverified qty; workers must enter/confirm physical count)
  const [checkQty, setCheckQty] = useState<Record<string, string>>(() => {
    const m: Record<string, string> = {};
    for (const it of d.items) {
      m[it.id] = it.checkedBaseQty > 0 ? String(it.checkedBaseQty) : "";
    }
    return m;
  });

  // New package form state
  const [weightKg, setWeightKg] = useState("1");
  const [lengthCm, setLengthCm] = useState("");
  const [widthCm, setWidthCm] = useState("");
  const [heightCm, setHeightCm] = useState("");
  const [packQty, setPackQty] = useState<Record<string, string>>(() => {
    const m: Record<string, string> = {};
    for (const it of d.items) {
      const rem = Math.max(0, it.checkedBaseQty - it.packedBaseQty);
      m[it.id] = String(rem);
    }
    return m;
  });

  // Sync controlled inputs whenever server data refreshes after checking/packing
  useEffect(() => {
    setCheckQty(() => {
      const m: Record<string, string> = {};
      for (const it of d.items) {
        m[it.id] = it.checkedBaseQty > 0 ? String(it.checkedBaseQty) : "";
      }
      return m;
    });
    setPackQty(() => {
      const m: Record<string, string> = {};
      for (const it of d.items) {
        const rem = Math.max(0, it.checkedBaseQty - it.packedBaseQty);
        m[it.id] = String(rem);
      }
      return m;
    });
  }, [d.items]);

  const allPickedVerified =
    d.items.length > 0 &&
    d.items.every((i) => i.checkedBaseQty >= i.pickedBaseQty);

  const hasCheckChanges = d.items.some((it) => {
    const raw = (checkQty[it.id] ?? "").trim();
    if (raw === "") return it.checkedBaseQty !== 0;
    return Number(raw) !== it.checkedBaseQty;
  });

  const hasRemainingToPack = d.items.some(
    (i) => i.checkedBaseQty - i.packedBaseQty > 0,
  );

  const allCheckedAndPacked =
    d.packages.length > 0 &&
    d.items.every(
      (i) => i.checkedBaseQty >= i.pickedBaseQty && i.packedBaseQty >= i.checkedBaseQty,
    );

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
      setError(null);
      try {
        const res = await fetch(`/api/v1/delivery-orders/${d.id}/cancel`, {
          method: "POST",
          headers: { "Idempotency-Key": crypto.randomUUID() },
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data?.error?.message ?? messages.outbound.doCancelError);
          return false;
        }
        toast.success(messages.toasts.doCancelled);
        router.refresh();
        return true;
      } catch {
        setError(messages.common.networkError);
        return false;
      }
    });
  }

  async function handleSaveChecking(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const items: Array<{ deliveryOrderItemId: string; checkedBaseQty: number }> = [];
    for (const it of d.items) {
      const raw = (checkQty[it.id] ?? "").trim();
      const val = raw === "" ? NaN : Number(raw);
      if (!Number.isFinite(val) || val < 0) {
        setError(
          messages.outbound.doCheckInvalidQtyError.replace("{sku}", it.product.sku),
        );
        return;
      }
      if (val > it.pickedBaseQty) {
        setError(
          messages.outbound.doCheckExceedsPickedError
            .replace("{sku}", it.product.sku)
            .replace("{qty}", formatNumberId(val))
            .replace("{picked}", formatNumberId(it.pickedBaseQty)),
        );
        return;
      }
      if (val < it.packedBaseQty) {
        setError(
          messages.outbound.doCheckBelowPackedError
            .replace("{sku}", it.product.sku)
            .replace("{qty}", formatNumberId(val))
            .replace("{packed}", formatNumberId(it.packedBaseQty)),
        );
        return;
      }
      items.push({ deliveryOrderItemId: it.id, checkedBaseQty: val });
    }

    await runLock(async () => {
      setError(null);
      try {
        const res = await fetch(`/api/v1/delivery-orders/${d.id}/check`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({ items }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data?.error?.message ?? messages.outbound.doCheckError);
          return false;
        }
        toast.success(messages.outbound.doCheckSavedSuccess);
        router.refresh();
        return true;
      } catch {
        setError(messages.common.networkError);
        return false;
      }
    });
  }

  async function handleCreatePackage(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const parsedWeight = Number(weightKg);
    if (!Number.isFinite(parsedWeight) || parsedWeight <= 0) {
      setError(messages.outbound.doPackWeightInvalidError);
      return;
    }

    const items: Array<{ deliveryOrderItemId: string; qtyBase: number }> = [];
    for (const it of d.items) {
      const rem = Math.max(0, it.checkedBaseQty - it.packedBaseQty);
      const val = Number(packQty[it.id] ?? "0");
      if (!Number.isFinite(val) || val < 0) {
        setError(messages.outbound.doPackError);
        return;
      }
      if (val > rem) {
        setError(
          messages.outbound.doPackExceedsRemainingError
            .replace("{sku}", it.product.sku)
            .replace("{qty}", formatNumberId(val))
            .replace("{rem}", formatNumberId(rem)),
        );
        return;
      }
      if (val > 0) {
        items.push({ deliveryOrderItemId: it.id, qtyBase: val });
      }
    }

    if (items.length === 0) {
      setError(messages.outbound.doPackNoItemsError);
      return;
    }

    await runLock(async () => {
      setError(null);
      try {
        const res = await fetch(`/api/v1/delivery-orders/${d.id}/packages`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({
            weightKg: parsedWeight,
            lengthCm: lengthCm.trim() ? Number(lengthCm) : null,
            widthCm: widthCm.trim() ? Number(widthCm) : null,
            heightCm: heightCm.trim() ? Number(heightCm) : null,
            items,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data?.error?.message ?? messages.outbound.doPackError);
          return false;
        }
        const pkgCode = data?.package?.code ?? "";
        toast.success(
          messages.outbound.doPackCreatedSuccess.replace("{code}", pkgCode),
        );
        router.refresh();
        return true;
      } catch {
        setError(messages.common.networkError);
        return false;
      }
    });
  }

  async function handleCompletePacking() {
    const ok = await confirm({
      title: messages.outbound.doCompletePackingButton,
      description: messages.outbound.doCompletePackingConfirm.replace(
        "{code}",
        d.code,
      ),
      confirmLabel: messages.outbound.doCompletePackingButton,
      cancelLabel: messages.common.cancel,
    });
    if (!ok) return;

    await runLock(async () => {
      setError(null);
      try {
        const res = await fetch(
          `/api/v1/delivery-orders/${d.id}/complete-packing`,
          {
            method: "POST",
            headers: { "Idempotency-Key": crypto.randomUUID() },
          },
        );
        const data = await res.json();
        if (!res.ok) {
          setError(
            data?.error?.message ?? messages.outbound.doCompletePackError,
          );
          return false;
        }
        toast.success(messages.outbound.doPackCompleteSuccess);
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
            <Link
              href={`/outbound/sales-orders/${d.salesOrder.id}`}
              className="font-mono text-foreground hover:underline"
            >
              {d.salesOrder.code}
            </Link>{" "}
            · {d.salesOrder.customer.name} · Staging:{" "}
            <span className="font-mono">{d.stagingLocation.code}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {d.status === "PACKED" && !d.shipment && canDispatch ? (
            <Link
              href={`/outbound/shipments/new?deliveryOrderId=${d.id}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90"
            >
              <Truck className="h-4 w-4" />
              {messages.outbound.doCreateShipmentButton}
            </Link>
          ) : null}

          {d.shipment ? (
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

      {error ? <Alert variant="error">{error}</Alert> : null}
      {scanNotice ? <Alert variant="default">{scanNotice}</Alert> : null}

      {/* Line Items Progress */}
      <Card className="overflow-hidden">
        <CardHeader className="border-b border-border py-3.5">
          <CardTitle className="text-base">{messages.outbound.soItemsTitle}</CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">{messages.outbound.soFieldProduct}</th>
                <th className="px-4 py-3 font-medium">{messages.outbound.doColRequested}</th>
                <th className="px-4 py-3 font-medium">{messages.outbound.doColPicked}</th>
                <th className="px-4 py-3 font-medium">{messages.outbound.doColChecked}</th>
                <th className="px-4 py-3 font-medium">{messages.outbound.doColPacked}</th>
                <th className="px-4 py-3 font-medium">{messages.outbound.doColDispatched}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {d.items.map((it) => (
                <tr key={it.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium">{it.product.name}</div>
                    <div className="font-mono text-xs text-muted-foreground">{it.product.sku}</div>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{formatNumberId(it.requestedBaseQty)} {it.product.baseUom}</td>
                  <td className="px-4 py-3 font-mono text-xs">{formatNumberId(it.pickedBaseQty)} {it.product.baseUom}</td>
                  <td className="px-4 py-3 font-mono text-xs">{formatNumberId(it.checkedBaseQty)} {it.product.baseUom}</td>
                  <td className="px-4 py-3 font-mono text-xs">{formatNumberId(it.packedBaseQty)} {it.product.baseUom}</td>
                  <td className="px-4 py-3 font-mono text-xs">{formatNumberId(it.dispatchedBaseQty)} {it.product.baseUom}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Picking Tasks */}
      <Card className="overflow-hidden">
        <CardHeader className="border-b border-border py-3.5">
          <CardTitle className="text-base">{messages.outbound.doPickingTasksTitle}</CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">{messages.outbound.pickColCode}</th>
                <th className="px-4 py-3 font-medium">{messages.outbound.pickColProduct}</th>
                <th className="px-4 py-3 font-medium">{messages.outbound.pickColRoute}</th>
                <th className="px-4 py-3 font-medium">{messages.outbound.pickColQty}</th>
                <th className="px-4 py-3 font-medium">{messages.outbound.pickColStatus}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {d.pickingTasks.map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-3">
                    <Link
                      href={`/outbound/picking/${t.id}`}
                      className="font-mono text-xs font-semibold hover:underline"
                    >
                      {t.code}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span className="font-mono font-medium">{t.product.sku}</span> — {t.product.name}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {t.fromLocation.code} → {t.toLocation.code}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {formatNumberId(t.pickedBaseQty)} / {formatNumberId(t.requiredBaseQty)} {t.product.baseUom}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={t.status === "COMPLETED" ? "default" : "outline"}>
                      {messages.outbound.pickStatusLabels[t.status]}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Checking Section */}
      {(d.status === "PICKED" || d.status === "CHECKING") && canCheck ? (
        <Card className="print:hidden">
          <CardHeader className="border-b border-border py-3.5">
            <CardTitle className="flex items-center gap-2 text-base">
              <ClipboardCheck className="h-4 w-4" />
              {messages.outbound.doCheckingTitle}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 p-5">
            <BarcodeScannerInput
              warehouseId={d.warehouse.id}
              expectedKind="PRODUCT"
              label={messages.outbound.doCheckingScanLabel}
              onScanMatch={(res) => {
                if (res.kind !== "PRODUCT") return;
                const matched = d.items.find((i) => i.product.id === res.product.id);
                if (!matched) {
                  setScanNotice(
                    messages.outbound.doScanNotInOrder.replace(
                      "{sku}",
                      res.product.sku,
                    ),
                  );
                  return;
                }
                setScanNotice(
                  messages.outbound.doScanMatched.replace(
                    "{sku}",
                    res.product.sku,
                  ),
                );
              }}
            />

            {allPickedVerified ? (
              <Alert variant="success">
                {messages.outbound.doCheckAllVerifiedNotice}
              </Alert>
            ) : d.status === "CHECKING" ? (
              <Alert variant="default">
                {messages.outbound.doCheckPartialWarning}
              </Alert>
            ) : null}

            <form onSubmit={handleSaveChecking} noValidate className="space-y-4">
              <div className="space-y-2">
                {d.items.map((it) => {
                  const fractional = isFractionalUom(it.product.baseUom);
                  return (
                    <div
                      key={it.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3"
                    >
                      <div className="text-xs">
                        <div className="font-medium">{it.product.name}</div>
                        <div className="font-mono text-muted-foreground">
                          {it.product.sku} · {messages.outbound.doColPicked}: {formatNumberId(it.pickedBaseQty)} {it.product.baseUom}
                        </div>
                      </div>
                      <Input
                        type="number"
                        min="0"
                        max={it.pickedBaseQty}
                        step={fractional ? "any" : "1"}
                        value={checkQty[it.id] ?? ""}
                        onChange={(e) =>
                          setCheckQty((prev) => ({ ...prev, [it.id]: e.target.value }))
                        }
                        className="w-32"
                      />
                    </div>
                  );
                })}
              </div>
              <Button
                type="submit"
                disabled={busy || (allPickedVerified && !hasCheckChanges)}
              >
                <CheckCircle2 className="mr-1.5 h-4 w-4" />
                {messages.outbound.doCheckingSaveButton}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {/* Packing Section */}
      {d.status === "CHECKING" && canPack ? (
        <Card className="print:hidden">
          <CardHeader className="border-b border-border py-3.5">
            <CardTitle className="flex items-center gap-2 text-base">
              <Box className="h-4 w-4" />
              {messages.outbound.doNewPackageTitle}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 p-5">
            {!hasRemainingToPack && allCheckedAndPacked ? (
              <Alert variant="success">
                {messages.outbound.doPackAllPackedNotice}
              </Alert>
            ) : null}

            <form onSubmit={handleCreatePackage} noValidate className="space-y-4">
              <div className="grid gap-3 md:grid-cols-4">
                <div className="space-y-1">
                  <Label className="text-xs">{messages.outbound.doWeightKg}</Label>
                  <Input type="number" min="0.001" step="any" value={weightKg} onChange={(e) => setWeightKg(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{messages.outbound.doLengthCm}</Label>
                  <Input type="number" min="0.1" step="any" value={lengthCm} onChange={(e) => setLengthCm(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{messages.outbound.doWidthCm}</Label>
                  <Input type="number" min="0.1" step="any" value={widthCm} onChange={(e) => setWidthCm(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{messages.outbound.doHeightCm}</Label>
                  <Input type="number" min="0.1" step="any" value={heightCm} onChange={(e) => setHeightCm(e.target.value)} />
                </div>
              </div>

              <div className="space-y-2">
                {d.items.map((it) => {
                  const rem = Math.max(0, it.checkedBaseQty - it.packedBaseQty);
                  const fractional = isFractionalUom(it.product.baseUom);
                  return (
                    <div
                      key={it.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border p-3"
                    >
                      <div className="text-xs">
                        <div className="font-medium">{it.product.name}</div>
                        <div className="font-mono text-muted-foreground">
                          {it.product.sku} · {messages.outbound.doRemainingToPack}:{" "}
                          {formatNumberId(rem)} {it.product.baseUom}
                        </div>
                      </div>
                      <Input
                        type="number"
                        min="0"
                        max={rem}
                        step={fractional ? "any" : "1"}
                        value={packQty[it.id] ?? "0"}
                        onChange={(e) =>
                          setPackQty((prev) => ({ ...prev, [it.id]: e.target.value }))
                        }
                        className="w-32"
                        disabled={rem <= 0}
                      />
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="submit"
                  disabled={busy || !hasRemainingToPack}
                >
                  <Box className="mr-1.5 h-4 w-4" />
                  {messages.outbound.doCreatePackageButton}
                </Button>
                {allCheckedAndPacked ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleCompletePacking}
                    disabled={busy}
                  >
                    <CheckCircle2 className="mr-1.5 h-4 w-4" />
                    {messages.outbound.doCompletePackingButton}
                  </Button>
                ) : null}
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {/* Created Packages & Printable Labels */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between border-b border-border py-3.5">
          <CardTitle className="text-base">{messages.outbound.doPackingTitle}</CardTitle>
          {d.packages.length > 0 ? (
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
            <div className="grid gap-4 md:grid-cols-2">
              {d.packages.map((pkg) => (
                <div
                  key={pkg.id}
                  className="space-y-2 rounded-lg border border-border p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold">
                      {pkg.code}
                    </span>
                    <Badge variant={pkg.verifiedAt ? "default" : "outline"}>
                      {pkg.verifiedAt
                        ? messages.outbound.shipVerifiedBadge
                        : messages.outbound.shipUnverifiedBadge}
                    </Badge>
                  </div>
                  <BarcodeSvg value={pkg.code} height={42} />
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

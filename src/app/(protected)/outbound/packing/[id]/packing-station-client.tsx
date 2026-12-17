"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Box,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Printer,
  Truck,
} from "lucide-react";
import { BarcodeScannerInput } from "@/components/barcode/barcode-scanner-input";
import { createCode128SvgElement } from "@/components/barcode/barcode-svg";
import { useActorPermissions } from "@/components/providers/actor-permissions";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { canAccessOutboundTab } from "@/lib/navigation-access";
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
import type { DeliveryOrderStatusValue } from "@/server/modules/outbound/outbound.schema";

interface PackingStationProps {
  deliveryOrder: {
    id: string;
    code: string;
    status: DeliveryOrderStatusValue;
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
    items: Array<{
      id: string;
      product: { id: string; sku: string; name: string; baseUom: string };
      requestedBaseQty: number;
      pickedBaseQty: number;
      checkedBaseQty: number;
      packedBaseQty: number;
      dispatchedBaseQty: number;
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
  canCheck: boolean;
  canPack: boolean;
  canDispatch: boolean;
}

export function PackingStationClient({
  deliveryOrder: d,
  canCheck,
  canPack,
  canDispatch,
}: PackingStationProps) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const permissions = useActorPermissions();
  const canReadSo = canAccessOutboundTab(permissions, "so");
  const canReadShipments = canAccessOutboundTab(permissions, "shipments");
  const confirm = useConfirm();
  const toast = useToast();
  const { submitting: busy, run: runLock } = useSubmitLock();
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
      (i) =>
        i.checkedBaseQty >= i.pickedBaseQty &&
        i.packedBaseQty >= i.checkedBaseQty,
    );

  const isCheckingStage = d.status === "PICKED" || d.status === "CHECKING";
  const isPackingStage = d.status === "CHECKING";

  async function handleSaveChecking(e: React.FormEvent) {
    e.preventDefault();

    for (const it of d.items) {
      const raw = (checkQty[it.id] ?? "").trim();
      const qty = raw === "" ? 0 : Number(raw);
      if (!Number.isFinite(qty) || qty < 0) {
        toast.error(messages.outbound.doCheckError);
        return;
      }
      if (!isFractionalUom(it.product.baseUom) && !Number.isInteger(qty)) {
        toast.error(
          messages.outbound.wholeUnitQtyError
            .replace("{sku}", it.product.sku)
            .replace("{uom}", it.product.baseUom),
        );
        return;
      }
      if (qty > it.pickedBaseQty) {
        toast.error(
          `${it.product.sku}: ${messages.outbound.doColChecked} (${qty}) > ${messages.outbound.doColPicked} (${it.pickedBaseQty})`,
        );
        return;
      }
    }

    await runLock(async () => {
      try {
        const items = d.items.map((it) => ({
          deliveryOrderItemId: it.id,
          checkedBaseQty: Number(checkQty[it.id] || 0),
        }));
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
          toast.error(data?.error?.message ?? messages.outbound.doCheckError);
          return false;
        }
        toast.success(messages.outbound.doCheckSavedSuccess);
        router.refresh();
        return true;
      } catch {
        toast.error(messages.common.networkError);
        return false;
      }
    });
  }

  async function handleCreatePackage(e: React.FormEvent) {
    e.preventDefault();
    const parsedWeight = Number(weightKg);
    if (!Number.isFinite(parsedWeight) || parsedWeight <= 0) {
      toast.error(messages.outbound.doPackError);
      return;
    }

    const items: Array<{ deliveryOrderItemId: string; qtyBase: number }> = [];
    for (const it of d.items) {
      const raw = (packQty[it.id] ?? "").trim();
      const qty = raw === "" ? 0 : Number(raw);
      if (!Number.isFinite(qty) || qty < 0) {
        toast.error(messages.outbound.doPackError);
        return;
      }
      if (qty > 0) {
        if (!isFractionalUom(it.product.baseUom) && !Number.isInteger(qty)) {
          toast.error(
            messages.outbound.wholeUnitQtyError
              .replace("{sku}", it.product.sku)
              .replace("{uom}", it.product.baseUom),
          );
          return;
        }
        const rem = Math.max(0, it.checkedBaseQty - it.packedBaseQty);
        if (qty > rem) {
          toast.error(
            `${it.product.sku}: ${qty} > ${messages.outbound.doRemainingToPack} (${rem})`,
          );
          return;
        }
        items.push({ deliveryOrderItemId: it.id, qtyBase: qty });
      }
    }

    if (items.length === 0) {
      toast.error(messages.outbound.doPackNoItemsError);
      return;
    }

    await runLock(async () => {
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
          toast.error(data?.error?.message ?? messages.outbound.doPackError);
          return false;
        }
        const pkgCode = data?.package?.code ?? "";
        toast.success(
          messages.outbound.doPackCreatedSuccess.replace("{code}", pkgCode),
        );
        router.refresh();
        return true;
      } catch {
        toast.error(messages.common.networkError);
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
          toast.error(
            data?.error?.message ?? messages.outbound.doCompletePackError,
          );
          return false;
        }
        toast.success(messages.outbound.doPackCompleteSuccess);
        router.refresh();
        return true;
      } catch {
        toast.error(messages.common.networkError);
        return false;
      }
    });
  }

  function handlePrintPackageLabel(
    pkg: PackingStationProps["deliveryOrder"]["packages"][number],
  ) {
    const printWin = window.open("", "_blank", "width=460,height=380");
    if (!printWin) return;

    const doc = printWin.document;
    doc.title = pkg.code;

    const style = doc.createElement("style");
    style.textContent = [
      "body { font-family: ui-sans-serif, system-ui, sans-serif; margin: 16px; color: #000; }",
      ".label { border: 1.5px solid #000; padding: 14px; width: 340px; }",
      ".header { font-size: 11px; font-family: monospace; text-transform: uppercase; margin-bottom: 4px; }",
      ".customer { font-size: 14px; font-weight: 700; margin-bottom: 10px; }",
      ".barcode-wrap { text-align: center; margin: 8px 0; }",
      "svg { max-width: 100%; height: 54px; }",
      ".code { font-family: monospace; font-size: 14px; font-weight: 700; text-align: center; letter-spacing: 0.05em; margin-top: 4px; }",
      ".meta { font-size: 11px; text-align: center; color: #333; margin-top: 4px; }",
      ".items { border-top: 1px dashed #000; margin-top: 10px; padding-top: 8px; font-size: 11px; }",
      ".item-row { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 3px; }",
    ].join("\n");
    doc.head.appendChild(style);

    const container = doc.createElement("div");
    container.className = "label";

    const headerEl = doc.createElement("div");
    headerEl.className = "header";
    headerEl.textContent = `${d.warehouse.code} · DO: ${d.code} · SO: ${d.salesOrder.code}`;
    container.appendChild(headerEl);

    const customerEl = doc.createElement("div");
    customerEl.className = "customer";
    customerEl.textContent = d.salesOrder.customer.name;
    container.appendChild(customerEl);

    const barcodeWrap = doc.createElement("div");
    barcodeWrap.className = "barcode-wrap";
    barcodeWrap.appendChild(createCode128SvgElement(doc, pkg.code, 54));
    container.appendChild(barcodeWrap);

    const codeEl = doc.createElement("div");
    codeEl.className = "code";
    codeEl.textContent = pkg.code;
    container.appendChild(codeEl);

    const dimText =
      pkg.lengthCm && pkg.widthCm && pkg.heightCm
        ? ` · ${pkg.lengthCm}×${pkg.widthCm}×${pkg.heightCm} cm`
        : "";
    const metaEl = doc.createElement("div");
    metaEl.className = "meta";
    metaEl.textContent = `${formatNumberId(pkg.weightKg)} kg${dimText}`;
    container.appendChild(metaEl);

    const itemsWrap = doc.createElement("div");
    itemsWrap.className = "items";
    for (const pi of pkg.items) {
      const row = doc.createElement("div");
      row.className = "item-row";
      const left = doc.createElement("span");
      left.textContent = `${pi.product.sku} — ${pi.product.name}`;
      const right = doc.createElement("span");
      right.textContent = `${formatNumberId(pi.qtyBase)} ${pi.product.baseUom}`;
      row.appendChild(left);
      row.appendChild(right);
      itemsWrap.appendChild(row);
    }
    container.appendChild(itemsWrap);

    doc.body.appendChild(container);
    printWin.focus();
    printWin.print();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 print:hidden">
        <div className="space-y-1">
          <Link
            href="/outbound/packing"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {messages.outbound.packBackToQueue}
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
          <Link
            href={`/outbound/delivery-orders/${d.id}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-input bg-background px-3.5 text-sm font-medium hover:bg-accent"
          >
            <FileText className="h-4 w-4" />
            {messages.outbound.packViewDoOverview}
          </Link>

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
        </div>
      </div>

      {scanNotice ? <Alert variant="default">{scanNotice}</Alert> : null}

      {!isCheckingStage && d.status !== "PACKED" ? (
        <Alert variant="default">
          {messages.outbound.packNoActionableNotice}
        </Alert>
      ) : null}

      {/* Step 1: Checking / Item Verification */}
      {isCheckingStage && canCheck ? (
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
                const matched = d.items.find(
                  (i) => i.product.id === res.product.id,
                );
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

            <form
              onSubmit={handleSaveChecking}
              noValidate
              className="space-y-4"
            >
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
                          {it.product.sku} · {messages.outbound.doColPicked}:{" "}
                          {formatNumberId(it.pickedBaseQty)}{" "}
                          {it.product.baseUom}
                        </div>
                      </div>
                      <Input
                        type="number"
                        min="0"
                        max={it.pickedBaseQty}
                        step={fractional ? "any" : "1"}
                        value={checkQty[it.id] ?? ""}
                        onChange={(e) =>
                          setCheckQty((prev) => ({
                            ...prev,
                            [it.id]: e.target.value,
                          }))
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

      {/* Step 2: Packing & Package Creation */}
      {isPackingStage && canPack ? (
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

            <form
              onSubmit={handleCreatePackage}
              noValidate
              className="space-y-4"
            >
              <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                <div className="space-y-1">
                  <Label className="text-xs">
                    {messages.outbound.doWeightKg}
                  </Label>
                  <Input
                    type="number"
                    min="0.001"
                    step="any"
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">
                    {messages.outbound.doLengthCm}
                  </Label>
                  <Input
                    type="number"
                    min="0.1"
                    step="any"
                    value={lengthCm}
                    onChange={(e) => setLengthCm(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">
                    {messages.outbound.doWidthCm}
                  </Label>
                  <Input
                    type="number"
                    min="0.1"
                    step="any"
                    value={widthCm}
                    onChange={(e) => setWidthCm(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">
                    {messages.outbound.doHeightCm}
                  </Label>
                  <Input
                    type="number"
                    min="0.1"
                    step="any"
                    value={heightCm}
                    onChange={(e) => setHeightCm(e.target.value)}
                  />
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
                          {it.product.sku} ·{" "}
                          {messages.outbound.doRemainingToPack}:{" "}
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
                          setPackQty((prev) => ({
                            ...prev,
                            [it.id]: e.target.value,
                          }))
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

      {/* Created Packages */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border py-3.5">
          <CardTitle className="text-base">
            {messages.outbound.doPackingTitle}
          </CardTitle>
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
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-xs print:hidden"
                        onClick={() => handlePrintPackageLabel(pkg)}
                      >
                        <Printer className="mr-1 h-3 w-3" />
                        {messages.outbound.packPrintSingleLabel}
                      </Button>
                      <Badge variant={pkg.verifiedAt ? "default" : "outline"}>
                        {pkg.verifiedAt
                          ? messages.outbound.shipVerifiedBadge
                          : messages.outbound.shipUnverifiedBadge}
                      </Badge>
                    </div>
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

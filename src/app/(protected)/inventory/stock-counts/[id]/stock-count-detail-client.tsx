"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, RefreshCw, Save, Send, X } from "lucide-react";
import { BarcodeScannerInput } from "@/components/barcode/barcode-scanner-input";
import { useActorPermissions } from "@/components/providers/actor-permissions";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { canAccessInventoryTab } from "@/lib/navigation-access";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useSubmitLock } from "@/hooks/use-submit-lock";
import { formatNumberId } from "@/lib/format";
import type {
  StockCountStatusValue,
  StockCountTypeValue,
} from "@/server/modules/inventory-control/inventory-control.schema";
import type { StockStatusValue } from "@/server/modules/inventory/inventory.schema";

interface StockCountDetailProps {
  stockCount: {
    id: string;
    code: string;
    type: StockCountTypeValue;
    isBlind: boolean;
    hideSystemQty: boolean;
    status: StockCountStatusValue;
    notes: string | null;
    warehouse: { id: string; code: string; name: string };
    adjustments: Array<{ id: string; code: string; status: string }>;
    items: Array<{
      id: string;
      location: { id: string; code: string; name: string };
      product: { id: string; sku: string; name: string; baseUom: string };
      stockStatus: StockStatusValue;
      expectedQty: number | null;
      countedQty: number | null;
      recountQty: number | null;
      varianceQty: number | null;
      needsRecount: boolean;
      investigationNote: string | null;
    }>;
  };
  canExecute: boolean;
  canApprove: boolean;
  canInvestigate: boolean;
}

export function StockCountDetailClient({
  stockCount: sc,
  canExecute,
  canApprove,
  canInvestigate,
}: StockCountDetailProps) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const permissions = useActorPermissions();
  const canReadAdjustments = canAccessInventoryTab(permissions, "adjustments");
  const confirm = useConfirm();
  const toast = useToast();
  const { submitting: busy, run: runLock } = useSubmitLock();
  const [notice, setNotice] = useState<string | null>(null);

  const [counts, setCounts] = useState<Record<string, string>>({});
  const [recounts, setRecounts] = useState<Record<string, string>>({});
  const [scannedLocation, setScannedLocation] = useState<{
    id: string;
    code: string;
    name: string;
  } | null>(null);
  const [scannedProduct, setScannedProduct] = useState<{
    id: string;
    sku: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    const cMap: Record<string, string> = {};
    const rMap: Record<string, string> = {};
    for (const it of sc.items) {
      cMap[it.id] = it.countedQty !== null ? String(it.countedQty) : "";
      rMap[it.id] = it.recountQty !== null ? String(it.recountQty) : "";
    }
    setCounts(cMap);
    setRecounts(rMap);
  }, [sc.items]);

  const visibleItems = useMemo(() => {
    if (!scannedLocation && !scannedProduct) return sc.items;
    return sc.items.filter((it) => {
      if (scannedLocation && it.location.id !== scannedLocation.id) {
        return false;
      }
      if (scannedProduct && it.product.id !== scannedProduct.id) {
        return false;
      }
      return true;
    });
  }, [sc.items, scannedLocation, scannedProduct]);

  const hasScanFilter = Boolean(scannedLocation || scannedProduct);

  function focusItemInput(itemId: string) {
    window.requestAnimationFrame(() => {
      const el = document.getElementById(
        `count-input-${itemId}`,
      ) as HTMLInputElement | null;
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.focus();
        el.select();
      }
    });
  }

  const hasRecountItems = sc.items.some((i) => i.needsRecount);
  const showRecountCol =
    !sc.hideSystemQty ||
    hasRecountItems ||
    sc.items.some((i) => i.recountQty !== null);

  async function postEndpoint(
    endpoint: string,
    body?: Record<string, unknown>,
  ) {
    await runLock(async () => {
      setNotice(null);
      try {
        const res = await fetch(`/api/v1/stock-counts/${sc.id}/${endpoint}`, {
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
            data?.error?.message ?? messages.inventoryControl.cntActionError,
          );
          return false;
        }
        if (endpoint === "items") {
          toast.success(messages.toasts.stockCountSaved);
        } else if (endpoint === "submit") {
          toast.success(messages.toasts.stockCountSubmitted);
        } else if (endpoint === "request-recount") {
          toast.success(messages.toasts.stockCountRecountRequested);
        } else if (endpoint === "cancel") {
          toast.success(messages.inventoryControl.cntCancelSuccess);
        } else if (endpoint === "recount") {
          toast.success(messages.toasts.stockCountRecountSaved);
        } else if (endpoint === "approve") {
          toast.success(messages.toasts.stockCountApproved);
        }
        router.refresh();
        return true;
      } catch {
        toast.error(messages.common.networkError);
        return false;
      }
    });
  }

  function handleSaveCounts(e: React.FormEvent) {
    e.preventDefault();
    const items = sc.items
      .filter((it) => (counts[it.id] ?? "").trim() !== "")
      .map((it) => ({
        itemId: it.id,
        countedQty: Number(counts[it.id]),
      }));
    if (items.length === 0) return;
    void postEndpoint("items", { items });
  }

  function handleSaveRecounts(e: React.FormEvent) {
    e.preventDefault();
    const items = sc.items
      .filter((it) => it.needsRecount && (recounts[it.id] ?? "").trim() !== "")
      .map((it) => ({
        itemId: it.id,
        recountQty: Number(recounts[it.id]),
      }));
    if (items.length === 0) return;
    void postEndpoint("recount", { items });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/inventory/stock-counts"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {messages.inventoryControl.cntBack}
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-2xl font-semibold tracking-tight">
              {sc.code}
            </h1>
            <Badge variant={sc.status === "COMPLETED" ? "default" : "outline"}>
              {messages.inventoryControl.cntStatusLabels[sc.status]}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {sc.warehouse.code} — {sc.warehouse.name} ·{" "}
            {messages.inventoryControl.cntTypeLabels[sc.type]}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {sc.status === "IN_PROGRESS" && canExecute ? (
            <Button
              onClick={async () => {
                const ok = await confirm({
                  title: messages.inventoryControl.cntSubmitReview,
                  description: messages.inventoryControl.cntSubmitConfirm.replace(
                    "{code}",
                    sc.code,
                  ),
                  confirmLabel: messages.inventoryControl.cntSubmitReview,
                  cancelLabel: messages.common.cancel,
                });
                if (ok) void postEndpoint("submit");
              }}
              disabled={busy}
            >
              <Send className="mr-1.5 h-4 w-4" />
              {messages.inventoryControl.cntSubmitReview}
            </Button>
          ) : null}

          {(sc.status === "DRAFT" || sc.status === "IN_PROGRESS") &&
          (canExecute || canApprove) ? (
            <Button
              variant="destructive"
              onClick={async () => {
                const ok = await confirm({
                  title: messages.inventoryControl.cntCancelButton,
                  description: messages.inventoryControl.cntCancelConfirm.replace(
                    "{code}",
                    sc.code,
                  ),
                  confirmLabel: messages.inventoryControl.cntCancelButton,
                  cancelLabel: messages.common.cancel,
                  destructive: true,
                });
                if (ok) void postEndpoint("cancel");
              }}
              disabled={busy}
            >
              {messages.inventoryControl.cntCancelButton}
            </Button>
          ) : null}

          {sc.status === "PENDING_REVIEW" && canApprove && !hasRecountItems ? (
            <Button
              onClick={async () => {
                const ok = await confirm({
                  title: messages.inventoryControl.cntApproveButton,
                  description: messages.inventoryControl.cntApproveConfirm.replace(
                    "{code}",
                    sc.code,
                  ),
                  confirmLabel: messages.inventoryControl.cntApproveButton,
                  cancelLabel: messages.common.cancel,
                });
                if (ok) void postEndpoint("approve");
              }}
              disabled={busy}
            >
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              {messages.inventoryControl.cntApproveButton}
            </Button>
          ) : null}
        </div>
      </div>

      {sc.hideSystemQty ? (
        <Alert variant="default">{messages.inventoryControl.cntBlindBanner}</Alert>
      ) : null}
      {notice ? <Alert variant="default">{notice}</Alert> : null}

      {sc.adjustments.length > 0 ? (
        <Alert variant="success">
          {messages.inventoryControl.cntGeneratedAdjNotice}{" "}
          {sc.adjustments.map((a) =>
            canReadAdjustments ? (
              <Link
                key={a.id}
                href={`/inventory/adjustments/${a.id}`}
                className="ml-1 font-mono underline"
              >
                {a.code}
              </Link>
            ) : (
              <span key={a.id} className="ml-1 font-mono">
                {a.code}
              </span>
            ),
          )}
        </Alert>
      ) : null}

      {sc.status === "IN_PROGRESS" && canExecute ? (
        <Card>
          <CardContent className="space-y-3 p-4">
            <BarcodeScannerInput
              warehouseId={sc.warehouse.id}
              expectedKind="ANY"
              label={messages.inventoryControl.cntScanLabel}
              onScanMatch={(res) => {
                if (res.kind === "LOCATION") {
                  const locMatches = sc.items.filter(
                    (it) => it.location.id === res.location.id,
                  );
                  if (locMatches.length === 0) {
                    setNotice(
                      messages.inventoryControl.cntScanNotInCount.replace(
                        "{label}",
                        `${res.location.code} — ${res.location.name}`,
                      ),
                    );
                    return;
                  }
                  const combined = scannedProduct
                    ? locMatches.filter(
                        (it) => it.product.id === scannedProduct.id,
                      )
                    : locMatches;
                  setScannedLocation({
                    id: res.location.id,
                    code: res.location.code,
                    name: res.location.name,
                  });
                  if (scannedProduct && combined.length === 0) {
                    setScannedProduct(null);
                  }
                  const finalMatches =
                    combined.length > 0 ? combined : locMatches;
                  if (finalMatches.length === 1) {
                    const row = finalMatches[0]!;
                    setNotice(
                      messages.inventoryControl.cntScanMatchedSingle.replace(
                        "{label}",
                        `${row.location.code} · ${row.product.sku}`,
                      ),
                    );
                    focusItemInput(row.id);
                  } else {
                    setNotice(
                      messages.inventoryControl.cntScanMatchedMultiple
                        .replace("{count}", String(finalMatches.length))
                        .replace("{label}", res.location.code),
                    );
                  }
                } else if (res.kind === "PRODUCT") {
                  const prodMatches = sc.items.filter(
                    (it) => it.product.id === res.product.id,
                  );
                  if (prodMatches.length === 0) {
                    setNotice(
                      messages.inventoryControl.cntScanNotInCount.replace(
                        "{label}",
                        `${res.product.sku} — ${res.product.name}`,
                      ),
                    );
                    return;
                  }
                  const combined = scannedLocation
                    ? prodMatches.filter(
                        (it) => it.location.id === scannedLocation.id,
                      )
                    : prodMatches;
                  setScannedProduct({
                    id: res.product.id,
                    sku: res.product.sku,
                    name: res.product.name,
                  });
                  if (scannedLocation && combined.length === 0) {
                    setScannedLocation(null);
                  }
                  const finalMatches =
                    combined.length > 0 ? combined : prodMatches;
                  if (finalMatches.length === 1) {
                    const row = finalMatches[0]!;
                    setNotice(
                      messages.inventoryControl.cntScanMatchedSingle.replace(
                        "{label}",
                        `${row.location.code} · ${row.product.sku}`,
                      ),
                    );
                    focusItemInput(row.id);
                  } else {
                    setNotice(
                      messages.inventoryControl.cntScanMatchedMultiple
                        .replace("{count}", String(finalMatches.length))
                        .replace("{label}", res.product.sku),
                    );
                  }
                }
              }}
            />

            {hasScanFilter ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {scannedLocation ? (
                  <button
                    type="button"
                    onClick={() => setScannedLocation(null)}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-1 font-mono hover:bg-accent"
                  >
                    {scannedLocation.code}
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
                {scannedProduct ? (
                  <button
                    type="button"
                    onClick={() => setScannedProduct(null)}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-1 font-mono hover:bg-accent"
                  >
                    {scannedProduct.sku}
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={() => {
                    setScannedLocation(null);
                    setScannedProduct(null);
                    setNotice(null);
                  }}
                >
                  {messages.inventoryControl.cntScanClearFilter} ({sc.items.length})
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <form
        onSubmit={
          sc.status === "IN_PROGRESS" ? handleSaveCounts : handleSaveRecounts
        }
        className="space-y-4"
      >
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">
                    {messages.inventoryControl.adjFieldLocation}
                  </th>
                  <th className="px-4 py-3 font-medium">
                    {messages.inventoryControl.adjFieldProduct}
                  </th>
                  {!sc.hideSystemQty ? (
                    <th className="px-4 py-3 text-right font-medium">
                      {messages.inventoryControl.adjColExpected}
                    </th>
                  ) : null}
                  <th className="px-4 py-3 text-right font-medium">
                    {messages.inventoryControl.cntColCounted}
                  </th>
                  {showRecountCol ? (
                    <th className="px-4 py-3 text-right font-medium">
                      {messages.inventoryControl.cntColRecount}
                    </th>
                  ) : null}
                  {!sc.hideSystemQty ? (
                    <th className="px-4 py-3 text-right font-medium">
                      {messages.inventoryControl.cntColVariance}
                    </th>
                  ) : null}
                  {sc.status === "PENDING_REVIEW" &&
                  canInvestigate &&
                  !sc.hideSystemQty ? (
                    <th className="px-4 py-3 text-right font-medium" />
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {visibleItems.map((it) => (
                  <tr
                    key={it.id}
                    className={hasScanFilter ? "bg-accent/30" : undefined}
                  >
                    <td className="px-4 py-3 font-mono text-xs">
                      {it.location.code}
                      <div className="text-muted-foreground">
                        {messages.inventory.statusLabels[it.stockStatus]}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{it.product.name}</div>
                      <div className="font-mono text-xs text-muted-foreground">
                        {it.product.sku}
                      </div>
                      {it.needsRecount ? (
                        <Badge variant="destructive" className="mt-1">
                          {messages.inventoryControl.cntNeedsRecountBadge}
                        </Badge>
                      ) : null}
                    </td>
                    {!sc.hideSystemQty ? (
                      <td className="px-4 py-3 text-right font-mono text-xs">
                        {it.expectedQty !== null
                          ? `${formatNumberId(it.expectedQty)} ${it.product.baseUom}`
                          : "—"}
                      </td>
                    ) : null}
                    <td className="px-4 py-3 text-right">
                      {sc.status === "IN_PROGRESS" && canExecute ? (
                        <Input
                          id={`count-input-${it.id}`}
                          type="number"
                          min="0"
                          step="any"
                          value={counts[it.id] ?? ""}
                          onChange={(e) =>
                            setCounts((prev) => ({
                              ...prev,
                              [it.id]: e.target.value,
                            }))
                          }
                          className="ml-auto w-28 text-right"
                        />
                      ) : (
                        <span className="font-mono text-xs">
                          {it.countedQty !== null
                            ? `${formatNumberId(it.countedQty)} ${it.product.baseUom}`
                            : "—"}
                        </span>
                      )}
                    </td>
                    {showRecountCol ? (
                      <td className="px-4 py-3 text-right">
                        {sc.status === "PENDING_REVIEW" &&
                        it.needsRecount &&
                        canExecute ? (
                          <Input
                            type="number"
                            min="0"
                            step="any"
                            value={recounts[it.id] ?? ""}
                            onChange={(e) =>
                              setRecounts((prev) => ({
                                ...prev,
                                [it.id]: e.target.value,
                              }))
                            }
                            className="ml-auto w-28 text-right"
                          />
                        ) : (
                          <span className="font-mono text-xs">
                            {it.recountQty !== null
                              ? `${formatNumberId(it.recountQty)} ${it.product.baseUom}`
                              : "—"}
                          </span>
                        )}
                      </td>
                    ) : null}
                    {!sc.hideSystemQty ? (
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold">
                        {it.varianceQty !== null
                          ? `${it.varianceQty > 0 ? "+" : ""}${formatNumberId(it.varianceQty)}`
                          : "—"}
                      </td>
                    ) : null}
                    {sc.status === "PENDING_REVIEW" &&
                    canInvestigate &&
                    !sc.hideSystemQty ? (
                      <td className="px-4 py-3 text-right">
                        {!it.needsRecount ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              void postEndpoint("request-recount", {
                                itemIds: [it.id],
                              })
                            }
                          >
                            <RefreshCw className="mr-1 h-3 w-3" />
                            {messages.inventoryControl.cntRequestRecount}
                          </Button>
                        ) : null}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {sc.status === "IN_PROGRESS" && canExecute ? (
          <Button type="submit" disabled={busy}>
            <Save className="mr-1.5 h-4 w-4" />
            {messages.inventoryControl.cntSaveCounts}
          </Button>
        ) : null}

        {sc.status === "PENDING_REVIEW" && hasRecountItems && canExecute ? (
          <Button type="submit" disabled={busy}>
            <Save className="mr-1.5 h-4 w-4" />
            {messages.inventoryControl.cntSaveRecount}
          </Button>
        ) : null}
      </form>
    </div>
  );
}

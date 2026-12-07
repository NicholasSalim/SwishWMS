"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, RefreshCw, Save, Send } from "lucide-react";
import { BarcodeScannerInput } from "@/components/barcode/barcode-scanner-input";
import { useAppPreferences } from "@/components/providers/app-preferences";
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
  const confirm = useConfirm();
  const toast = useToast();
  const { submitting: busy, run: runLock } = useSubmitLock();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [counts, setCounts] = useState<Record<string, string>>({});
  const [recounts, setRecounts] = useState<Record<string, string>>({});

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

  const hasRecountItems = sc.items.some((i) => i.needsRecount);

  async function postEndpoint(
    endpoint: string,
    body?: Record<string, unknown>,
  ) {
    await runLock(async () => {
      setError(null);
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
          setError(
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
        } else if (endpoint === "recount") {
          toast.success(messages.toasts.stockCountRecountSaved);
        } else if (endpoint === "approve") {
          toast.success(messages.toasts.stockCountApproved);
        }
        router.refresh();
        return true;
      } catch {
        setError(messages.common.networkError);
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
      {error ? <Alert variant="error">{error}</Alert> : null}
      {notice ? <Alert variant="default">{notice}</Alert> : null}

      {sc.adjustments.length > 0 ? (
        <Alert variant="success">
          {messages.inventoryControl.cntGeneratedAdjNotice}{" "}
          {sc.adjustments.map((a) => (
            <Link
              key={a.id}
              href={`/inventory/adjustments/${a.id}`}
              className="ml-1 font-mono underline"
            >
              {a.code}
            </Link>
          ))}
        </Alert>
      ) : null}

      {sc.status === "IN_PROGRESS" && canExecute ? (
        <Card>
          <CardContent className="p-4">
            <BarcodeScannerInput
              warehouseId={sc.warehouse.id}
              expectedKind="ANY"
              label={messages.inventoryControl.cntScanLabel}
              onScanMatch={(res) => {
                if (res.kind === "PRODUCT") {
                  setNotice(`${res.product.sku} — ${res.product.name}`);
                } else {
                  setNotice(`${res.location.code} — ${res.location.name}`);
                }
              }}
            />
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
                  {!sc.hideSystemQty ? (
                    <th className="px-4 py-3 text-right font-medium">
                      {messages.inventoryControl.cntColRecount}
                    </th>
                  ) : null}
                  {!sc.hideSystemQty ? (
                    <th className="px-4 py-3 text-right font-medium">
                      {messages.inventoryControl.cntColVariance}
                    </th>
                  ) : null}
                  {sc.status === "PENDING_REVIEW" && canInvestigate ? (
                    <th className="px-4 py-3 text-right font-medium" />
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sc.items.map((it) => (
                  <tr key={it.id}>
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
                    {!sc.hideSystemQty ? (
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
                    {sc.status === "PENDING_REVIEW" && canInvestigate ? (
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

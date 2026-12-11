"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useToast } from "@/components/ui/toast";
import { useSubmitLock } from "@/hooks/use-submit-lock";
import {
  STOCK_STATUS_VALUES,
  type StockStatusValue,
} from "@/server/modules/inventory/inventory.schema";

interface LineDraft {
  key: number;
  locationId: string;
  productId: string;
  stockStatus: StockStatusValue;
  actualQty: string;
  note: string;
}

export function NewAdjustmentClient({
  warehouses,
  locations,
  products,
}: {
  warehouses: Array<{ id: string; code: string; name: string }>;
  locations: Array<{ id: string; warehouseId: string; code: string; name: string; type: string }>;
  products: Array<{ id: string; sku: string; name: string; baseUom: string }>;
}) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const toast = useToast();
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id ?? "");
  const [reason, setReason] = useState("");
  const [submitImmediately, setSubmitImmediately] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { submitting, run: runSubmit } = useSubmitLock();

  const whLocations = useMemo(
    () => locations.filter((l) => l.warehouseId === warehouseId),
    [locations, warehouseId],
  );

  const [lines, setLines] = useState<LineDraft[]>([
    {
      key: 1,
      locationId: whLocations[0]?.id ?? "",
      productId: products[0]?.id ?? "",
      stockStatus: "AVAILABLE",
      actualQty: "0",
      note: "",
    },
  ]);
  const [nextKey, setNextKey] = useState(2);

  const whOptions = useMemo(
    () => warehouses.map((w) => ({ value: w.id, label: `${w.code} — ${w.name}` })),
    [warehouses],
  );
  const locOptions = useMemo(
    () =>
      whLocations.map((l) => ({
        value: l.id,
        label: `${l.code} — ${l.name} (${l.type})`,
      })),
    [whLocations],
  );
  const prodOptions = useMemo(
    () => products.map((p) => ({ value: p.id, label: `${p.sku} — ${p.name}` })),
    [products],
  );

  function addLine() {
    setLines((prev) => [
      ...prev,
      {
        key: nextKey,
        locationId: whLocations[0]?.id ?? "",
        productId: products[0]?.id ?? "",
        stockStatus: "AVAILABLE",
        actualQty: "0",
        note: "",
      },
    ]);
    setNextKey((k) => k + 1);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    await runSubmit(
      async () => {
        try {
          const res = await fetch("/api/v1/adjustments", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": crypto.randomUUID(),
            },
            body: JSON.stringify({
              warehouseId,
              reason: reason.trim(),
              submitImmediately,
              items: lines.map((l) => ({
                locationId: l.locationId,
                productId: l.productId,
                stockStatus: l.stockStatus,
                actualQty: Number(l.actualQty),
                note: l.note.trim() || null,
              })),
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            setError(
              data?.error?.message ?? messages.inventoryControl.adjCreateError,
            );
            return false;
          }
          toast.success(messages.toasts.adjustmentCreated);
          const createdId = data?.adjustment?.id;
          router.push(
            createdId
              ? `/inventory/adjustments/${createdId}`
              : "/inventory/adjustments",
          );
          router.refresh();
          return true;
        } catch {
          setError(messages.common.networkError);
          return false;
        }
      },
      { keepLockedOnSuccess: true },
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link
          href="/inventory/adjustments"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {messages.inventoryControl.adjBack}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">
          {messages.inventoryControl.adjCreateTitle}
        </h1>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardContent className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{messages.inventoryControl.adjColWarehouse}</Label>
              <SearchableSelect
                value={warehouseId}
                onChange={(nextWh) => {
                  setWarehouseId(nextWh);
                  const firstLoc =
                    locations.find((l) => l.warehouseId === nextWh)?.id ?? "";
                  setLines((prev) =>
                    prev.map((l) => ({ ...l, locationId: firstLoc })),
                  );
                }}
                options={whOptions}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="adj-reason">
                {messages.inventoryControl.adjFieldReason}
              </Label>
              <Input
                id="adj-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
                minLength={3}
                maxLength={500}
              />
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground md:col-span-2">
              <input
                type="checkbox"
                checked={submitImmediately}
                onChange={(e) => setSubmitImmediately(e.target.checked)}
                className="h-4 w-4 rounded border-input"
              />
              {messages.inventoryControl.adjSubmitImmediately}
            </label>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-4 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">
                {messages.outbound.soItemsTitle}
              </h2>
              <Button type="button" variant="outline" size="sm" onClick={addLine}>
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                {messages.outbound.soAddItem}
              </Button>
            </div>

            <div className="space-y-3">
              {lines.map((line) => (
                <div
                  key={line.key}
                  className="grid grid-cols-1 gap-3 rounded-lg border border-border p-3 md:grid-cols-12"
                >
                  <div className="space-y-1 md:col-span-3">
                    <Label className="text-xs">
                      {messages.inventoryControl.adjFieldLocation}
                    </Label>
                    <SearchableSelect
                      value={line.locationId}
                      onChange={(v) =>
                        setLines((prev) =>
                          prev.map((l) =>
                            l.key === line.key ? { ...l, locationId: v } : l,
                          ),
                        )
                      }
                      options={locOptions}
                    />
                  </div>

                  <div className="space-y-1 md:col-span-4">
                    <Label className="text-xs">
                      {messages.inventoryControl.adjFieldProduct}
                    </Label>
                    <SearchableSelect
                      value={line.productId}
                      onChange={(v) =>
                        setLines((prev) =>
                          prev.map((l) =>
                            l.key === line.key ? { ...l, productId: v } : l,
                          ),
                        )
                      }
                      options={prodOptions}
                    />
                  </div>

                  <div className="space-y-1 md:col-span-2">
                    <Label className="text-xs">
                      {messages.inventoryControl.adjFieldStockStatus}
                    </Label>
                    <select
                      value={line.stockStatus}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l) =>
                            l.key === line.key
                              ? {
                                  ...l,
                                  stockStatus: e.target.value as StockStatusValue,
                                }
                              : l,
                          ),
                        )
                      }
                      className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                    >
                      {STOCK_STATUS_VALUES.map((st) => (
                        <option key={st} value={st}>
                          {messages.inventory.statusLabels[st]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1 md:col-span-2">
                    <Label className="text-xs">
                      {messages.inventoryControl.adjFieldActualQty}
                    </Label>
                    <Input
                      type="number"
                      min="0"
                      step="any"
                      value={line.actualQty}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l) =>
                            l.key === line.key
                              ? { ...l, actualQty: e.target.value }
                              : l,
                          ),
                        )
                      }
                      required
                    />
                  </div>

                  <div className="flex items-end md:col-span-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={lines.length === 1}
                      onClick={() =>
                        setLines((prev) =>
                          prev.length > 1
                            ? prev.filter((l) => l.key !== line.key)
                            : prev,
                        )
                      }
                    >
                      <Trash2 className="h-4 w-4 text-muted-foreground" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end gap-2">
          <Link
            href="/inventory/adjustments"
            className="inline-flex h-9 items-center rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-accent"
          >
            {messages.common.cancel}
          </Link>
          <Button type="submit" disabled={submitting}>
            {submitting
              ? messages.common.saving
              : messages.inventoryControl.adjSubmitButton}
          </Button>
        </div>
      </form>
    </div>
  );
}

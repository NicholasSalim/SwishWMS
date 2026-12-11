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
import { formatNumberId } from "@/lib/format";
import { isFractionalUom } from "@/lib/uom";

export interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

export interface CustomerOption {
  id: string;
  code: string;
  name: string;
}

export interface ProductOption {
  id: string;
  sku: string;
  name: string;
  baseUom: string;
  uoms: string[];
  uomFactors?: Record<string, number>;
}

interface LineDraft {
  key: number;
  productId: string;
  uomCode: string;
  orderedQty: string;
  unitPrice: string;
}

interface InitialSoData {
  id: string;
  code: string;
  warehouseId: string;
  customerId: string;
  expectedDate: string;
  customerPoRef: string;
  notes: string;
  items: Array<{
    productId: string;
    uomCode: string;
    orderedQty: number;
    unitPrice: number | null;
  }>;
}

export function SoFormClient({
  mode,
  warehouses,
  customers,
  products,
  availableStockByWarehouse,
  initial,
}: {
  mode: "create" | "edit";
  warehouses: WarehouseOption[];
  customers: CustomerOption[];
  products: ProductOption[];
  availableStockByWarehouse?: Record<string, Record<string, number>>;
  initial?: InitialSoData;
}) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const toast = useToast();

  const initialWarehouseId = initial?.warehouseId ?? warehouses[0]?.id ?? "";
  const [warehouseId, setWarehouseId] = useState(initialWarehouseId);
  const [customerId, setCustomerId] = useState(
    initial?.customerId ?? customers[0]?.id ?? "",
  );
  const [expectedDate, setExpectedDate] = useState(initial?.expectedDate ?? "");
  const [customerPoRef, setCustomerPoRef] = useState(
    initial?.customerPoRef ?? "",
  );
  const [notes, setNotes] = useState(initial?.notes ?? "");

  const getFirstAvailableProduct = (whId: string) => {
    const whStock = availableStockByWarehouse?.[whId];
    if (!whStock) return undefined;
    return products.find((p) => (whStock[p.id] ?? 0) > 0);
  };

  const [lines, setLines] = useState<LineDraft[]>(() => {
    if (initial && initial.items.length > 0) {
      return initial.items.map((it, idx) => ({
        key: idx + 1,
        productId: it.productId,
        uomCode: it.uomCode,
        orderedQty: String(it.orderedQty),
        unitPrice: it.unitPrice !== null ? String(it.unitPrice) : "",
      }));
    }
    const firstAvail = getFirstAvailableProduct(initialWarehouseId);
    return [
      {
        key: 1,
        productId: firstAvail?.id ?? "",
        uomCode: firstAvail?.baseUom ?? "PCS",
        orderedQty: "1",
        unitPrice: "",
      },
    ];
  });
  const [nextKey, setNextKey] = useState(() =>
    initial ? initial.items.length + 1 : 2,
  );
  const [error, setError] = useState<string | null>(null);
  const { submitting, run: runSubmit } = useSubmitLock();

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );

  const warehouseOptions = useMemo(
    () =>
      warehouses.map((w) => ({
        value: w.id,
        label: `${w.code} — ${w.name}`,
      })),
    [warehouses],
  );

  const customerOptions = useMemo(
    () =>
      customers.map((c) => ({
        value: c.id,
        label: `${c.code} — ${c.name}`,
      })),
    [customers],
  );

  const warehouseStockMap = useMemo(
    () => availableStockByWarehouse?.[warehouseId] ?? {},
    [availableStockByWarehouse, warehouseId],
  );

  const productOptions = useMemo(
    () =>
      products.map((p) => {
        const available = warehouseStockMap[p.id] ?? 0;
        const hasStock = available > 0;
        return {
          value: p.id,
          label: `${p.sku} — ${p.name}`,
          sublabel: hasStock
            ? `${messages.outbound.soAvailableStockLabel}: ${formatNumberId(available)} ${p.baseUom}`
            : messages.outbound.soOutOfStockLabel,
          keywords: `${p.sku} ${p.name}`,
          disabled: !hasStock,
        };
      }),
    [
      products,
      warehouseStockMap,
      messages.outbound.soAvailableStockLabel,
      messages.outbound.soOutOfStockLabel,
    ],
  );

  function handleWarehouseChange(nextWhId: string) {
    setWarehouseId(nextWhId);
    const nextStockMap = availableStockByWarehouse?.[nextWhId] ?? {};
    setLines((prev) =>
      prev.map((l) => {
        if (!l.productId || (nextStockMap[l.productId] ?? 0) > 0) {
          return l;
        }
        return { ...l, productId: "" };
      }),
    );
  }

  function addLine() {
    const usedIds = new Set(lines.map((l) => l.productId));
    const whStock = availableStockByWarehouse?.[warehouseId] ?? {};
    const nextAvail = products.find(
      (p) => (whStock[p.id] ?? 0) > 0 && !usedIds.has(p.id),
    );
    setLines((prev) => [
      ...prev,
      {
        key: nextKey,
        productId: nextAvail?.id ?? "",
        uomCode: nextAvail?.baseUom ?? "PCS",
        orderedQty: "1",
        unitPrice: "",
      },
    ]);
    setNextKey((k) => k + 1);
  }

  function removeLine(key: number) {
    setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.key !== key) : prev));
  }

  function updateLine(key: number, patch: Partial<LineDraft>) {
    setLines((prev) =>
      prev.map((l) => {
        if (l.key !== key) return l;
        const next = { ...l, ...patch };
        if (patch.productId && patch.productId !== l.productId) {
          const prod = productById.get(patch.productId);
          if (prod) {
            next.uomCode = prod.baseUom;
          }
        }
        return next;
      }),
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const parsedItems = lines.map((l) => {
      const qty = Number(l.orderedQty);
      const price = l.unitPrice.trim() === "" ? null : Number(l.unitPrice);
      return {
        productId: l.productId,
        uomCode: l.uomCode,
        orderedQty: qty,
        unitPrice: price,
      };
    });

    if (!warehouseId || !customerId) {
      setError(
        mode === "create"
          ? messages.outbound.soCreateError
          : messages.outbound.soUpdateError,
      );
      return;
    }

    if (
      parsedItems.some(
        (it) => !it.productId || (warehouseStockMap[it.productId] ?? 0) <= 0,
      )
    ) {
      setError(messages.outbound.soNoAvailableStockError);
      return;
    }

    // Aggregate total requested base qty per product across all lines and enforce available stock cap
    const requestedBaseByProduct = new Map<string, number>();
    for (const it of parsedItems) {
      if (!Number.isFinite(it.orderedQty) || it.orderedQty <= 0) {
        setError(messages.outbound.soCreateError);
        return;
      }
      const prod = productById.get(it.productId);
      const factor = prod?.uomFactors?.[it.uomCode] ?? 1;
      const baseQty = Number((it.orderedQty * factor).toFixed(6));
      requestedBaseByProduct.set(
        it.productId,
        Number(
          ((requestedBaseByProduct.get(it.productId) ?? 0) + baseQty).toFixed(
            6,
          ),
        ),
      );
    }

    for (const [prodId, reqBase] of requestedBaseByProduct.entries()) {
      const avail = warehouseStockMap[prodId] ?? 0;
      if (reqBase > avail) {
        const prod = productById.get(prodId);
        const sku = prod?.sku ?? prodId;
        const uom = prod?.baseUom ?? "";
        setError(
          messages.outbound.soExceedsStockError
            .replace("{sku}", sku)
            .replace("{requested}", formatNumberId(reqBase))
            .replace("{available}", formatNumberId(avail))
            .replace("{uom}", uom),
        );
        return;
      }
    }

    await runSubmit(
      async () => {
        try {
          const url =
            mode === "create"
              ? "/api/v1/sales-orders"
              : `/api/v1/sales-orders/${initial!.id}`;
          const method = mode === "create" ? "POST" : "PATCH";
          const headers: Record<string, string> = {
            "Content-Type": "application/json",
          };
          if (method === "POST") {
            headers["Idempotency-Key"] = crypto.randomUUID();
          }

          const payload =
            mode === "create"
              ? {
                  warehouseId,
                  customerId,
                  expectedDate: expectedDate || null,
                  customerPoRef: customerPoRef.trim() || null,
                  notes: notes.trim() || null,
                  items: parsedItems,
                }
              : {
                  customerId,
                  expectedDate: expectedDate || null,
                  customerPoRef: customerPoRef.trim() || null,
                  notes: notes.trim() || null,
                  items: parsedItems,
                };

          const res = await fetch(url, {
            method,
            headers,
            body: JSON.stringify(payload),
          });
          const data = await res.json();

          if (!res.ok) {
            setError(
              data?.error?.message ??
                (mode === "create"
                  ? messages.outbound.soCreateError
                  : messages.outbound.soUpdateError),
            );
            return false;
          }

          toast.success(
            mode === "create"
              ? messages.toasts.soCreated
              : messages.toasts.soUpdated,
          );
          const targetId =
            mode === "create" ? data?.salesOrder?.id : initial!.id;
          router.push(
            targetId
              ? `/outbound/sales-orders/${targetId}`
              : "/outbound/sales-orders",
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
          href={
            mode === "edit" && initial
              ? `/outbound/sales-orders/${initial.id}`
              : "/outbound/sales-orders"
          }
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {messages.outbound.soBackToList}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">
          {mode === "create"
            ? messages.outbound.soCreateTitle
            : `${messages.outbound.soEditTitle} ${initial?.code ?? ""}`}
        </h1>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardContent className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{messages.outbound.soFieldWarehouse}</Label>
              <SearchableSelect
                value={warehouseId}
                onChange={handleWarehouseChange}
                options={warehouseOptions}
                disabled={mode === "edit"}
              />
            </div>

            <div className="space-y-1.5">
              <Label>{messages.outbound.soFieldCustomer}</Label>
              <SearchableSelect
                value={customerId}
                onChange={setCustomerId}
                options={customerOptions}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="so-expected-date">
                {messages.outbound.soFieldExpectedDate}
              </Label>
              <Input
                id="so-expected-date"
                type="date"
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="so-customer-po-ref">
                {messages.outbound.soFieldCustomerPoRef}
              </Label>
              <Input
                id="so-customer-po-ref"
                value={customerPoRef}
                onChange={(e) => setCustomerPoRef(e.target.value)}
                placeholder="PO-CUST-001"
                maxLength={64}
              />
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="so-notes">{messages.outbound.soFieldNotes}</Label>
              <Input
                id="so-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={1000}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-4 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">
                {messages.outbound.soItemsTitle}
              </h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addLine}
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                {messages.outbound.soAddItem}
              </Button>
            </div>

            <div className="space-y-3">
              {lines.map((line) => {
                const prod = productById.get(line.productId);
                const uoms = prod?.uoms ?? [line.uomCode];
                const fractional = isFractionalUom(line.uomCode);

                return (
                  <div
                    key={line.key}
                    className="grid grid-cols-1 gap-3 rounded-lg border border-border p-3 md:grid-cols-12"
                  >
                    <div className="space-y-1 md:col-span-5">
                      <Label className="text-xs">
                        {messages.outbound.soFieldProduct}
                      </Label>
                      <SearchableSelect
                        value={line.productId}
                        onChange={(v) => updateLine(line.key, { productId: v })}
                        options={productOptions}
                      />
                    </div>

                    <div className="space-y-1 md:col-span-2">
                      <Label className="text-xs">
                        {messages.outbound.soFieldUom}
                      </Label>
                      <select
                        value={line.uomCode}
                        onChange={(e) =>
                          updateLine(line.key, { uomCode: e.target.value })
                        }
                        className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {uoms.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1 md:col-span-2">
                      <Label className="text-xs">
                        {messages.outbound.soFieldQty}
                      </Label>
                      <Input
                        type="number"
                        min={fractional ? "0.001" : "1"}
                        step={fractional ? "any" : "1"}
                        value={line.orderedQty}
                        onChange={(e) =>
                          updateLine(line.key, { orderedQty: e.target.value })
                        }
                        required
                      />
                    </div>

                    <div className="space-y-1 md:col-span-2">
                      <Label className="text-xs">
                        {messages.outbound.soFieldUnitPrice}
                      </Label>
                      <Input
                        type="number"
                        min="0"
                        step="any"
                        value={line.unitPrice}
                        onChange={(e) =>
                          updateLine(line.key, { unitPrice: e.target.value })
                        }
                      />
                    </div>

                    <div className="flex items-end md:col-span-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={lines.length === 1}
                        onClick={() => removeLine(line.key)}
                        aria-label={messages.outbound.soRemoveItem}
                      >
                        <Trash2 className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <div className="flex items-center justify-end gap-2">
          <Link
            href={
              mode === "edit" && initial
                ? `/outbound/sales-orders/${initial.id}`
                : "/outbound/sales-orders"
            }
            className="inline-flex h-9 items-center rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-accent"
          >
            {messages.common.cancel}
          </Link>
          <Button type="submit" disabled={submitting}>
            {submitting
              ? messages.common.saving
              : mode === "create"
                ? messages.outbound.soSubmitCreate
                : messages.outbound.soSubmitEdit}
          </Button>
        </div>
      </form>
    </div>
  );
}

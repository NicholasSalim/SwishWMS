"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useToast } from "@/components/ui/toast";
import { useSubmitLock } from "@/hooks/use-submit-lock";
import { isFractionalUom } from "@/lib/uom";

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface SupplierOption {
  id: string;
  code: string;
  name: string;
}

interface ProductOption {
  id: string;
  sku: string;
  name: string;
  baseUom: string;
  uoms: string[];
}

interface LineDraft {
  key: number;
  productId: string;
  uomCode: string;
  orderedQty: string;
  unitPrice: string;
}

interface InitialPoDraft {
  id: string;
  code: string;
  warehouseId: string;
  supplierId: string;
  expectedDate: string | null;
  notes: string | null;
  items: Array<{
    productId: string;
    uomCode: string;
    orderedQty: number;
    unitPrice: number | null;
  }>;
}

export function NewPoClient({
  warehouses,
  suppliers,
  products,
  initialPo,
}: {
  warehouses: WarehouseOption[];
  suppliers: SupplierOption[];
  products: ProductOption[];
  initialPo?: InitialPoDraft;
}) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const toast = useToast();
  const firstProduct = products[0];
  const isEdit = Boolean(initialPo);

  const [warehouseId, setWarehouseId] = useState(
    initialPo?.warehouseId ?? warehouses[0]?.id ?? "",
  );
  const [supplierId, setSupplierId] = useState(
    initialPo?.supplierId ?? suppliers[0]?.id ?? "",
  );
  const [expectedDate, setExpectedDate] = useState(
    initialPo?.expectedDate ? initialPo.expectedDate.slice(0, 10) : "",
  );
  const [notes, setNotes] = useState(initialPo?.notes ?? "");
  const [lines, setLines] = useState<LineDraft[]>(() =>
    initialPo && initialPo.items.length > 0
      ? initialPo.items.map((item, idx) => ({
          key: idx + 1,
          productId: item.productId,
          uomCode: item.uomCode,
          orderedQty: String(item.orderedQty),
          unitPrice: item.unitPrice !== null ? String(item.unitPrice) : "",
        }))
      : [
          {
            key: 1,
            productId: firstProduct?.id ?? "",
            uomCode: firstProduct?.baseUom ?? "",
            orderedQty: "10",
            unitPrice: "",
          },
        ],
  );
  const [nextKey, setNextKey] = useState(
    initialPo ? initialPo.items.length + 1 : 2,
  );
  const { submitting, run: runSubmit } = useSubmitLock();

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products],
  );
  const supplierOptions = useMemo(
    () =>
      suppliers.map((sup) => ({
        value: sup.id,
        label: sup.name,
        sublabel: sup.code,
        keywords: `${sup.code} ${sup.name}`,
      })),
    [suppliers],
  );
  const productOptions = useMemo(
    () =>
      products.map((p) => ({
        value: p.id,
        label: p.name,
        sublabel: `${p.sku} · ${p.baseUom}`,
        keywords: `${p.sku} ${p.name} ${p.baseUom}`,
      })),
    [products],
  );

  function addLine() {
    setLines((prev) => [
      ...prev,
      {
        key: nextKey,
        productId: firstProduct?.id ?? "",
        uomCode: firstProduct?.baseUom ?? "",
        orderedQty: "10",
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
      prev.map((line) => {
        if (line.key !== key) return line;
        const next = { ...line, ...patch };
        if (patch.productId && patch.productId !== line.productId) {
          const prod = productById.get(patch.productId);
          if (prod) next.uomCode = prod.baseUom;
        }
        return next;
      }),
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await runSubmit(
      async (idempotencyKey) => {
        try {
          const url = initialPo
            ? `/api/v1/purchase-orders/${initialPo.id}`
            : "/api/v1/purchase-orders";
          const res = await fetch(url, {
            method: initialPo ? "PATCH" : "POST",
            headers: {
              "Content-Type": "application/json",
              ...(initialPo ? {} : { "Idempotency-Key": idempotencyKey }),
            },
            body: JSON.stringify({
              ...(initialPo ? {} : { warehouseId }),
              supplierId,
              expectedDate: expectedDate || null,
              notes: notes.trim() || null,
              items: lines.map((line) => ({
                productId: line.productId,
                uomCode: line.uomCode,
                orderedQty: Number(line.orderedQty),
                unitPrice: line.unitPrice.trim() ? Number(line.unitPrice) : null,
              })),
            }),
          });

          const payload = (await res.json()) as {
            purchaseOrder?: { id: string };
            id?: string;
            error?: { message?: string };
          };

          const targetId = payload.purchaseOrder?.id ?? payload.id ?? initialPo?.id;
          if (!res.ok || !targetId) {
            toast.error(
              payload.error?.message ??
                (initialPo
                  ? messages.inbound.poUpdateError
                  : messages.inbound.poCreateError),
            );
            return false;
          }

          toast.success(
            initialPo ? messages.toasts.poUpdated : messages.toasts.poCreated,
          );
          router.push(`/inbound/purchase-orders/${targetId}`);
          router.refresh();
          return true;
        } catch {
          toast.error(messages.common.networkError);
          return false;
        }
      },
      { keepLockedOnSuccess: true },
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={
            initialPo
              ? `/inbound/purchase-orders/${initialPo.id}`
              : "/inbound/purchase-orders"
          }
          className="mb-2 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {messages.inbound.poBackToList}
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">
          {initialPo
            ? `${messages.inbound.poEditTitle} (${initialPo.code})`
            : messages.inbound.poCreateTitle}
        </h1>
      </div>


      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardContent className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="warehouseId">
                {messages.inbound.poFieldWarehouse}
              </Label>
              <select
                id="warehouseId"
                required
                disabled={isEdit}
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-input-bg px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              >
                {warehouses.map((wh) => (
                  <option key={wh.id} value={wh.id}>
                    {wh.code} — {wh.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="supplierId">
                {messages.inbound.poFieldSupplier}
              </Label>
              <SearchableSelect
                id="supplierId"
                options={supplierOptions}
                value={supplierId}
                onChange={setSupplierId}
                ariaLabel={messages.inbound.poFieldSupplier}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="expectedDate">
                {messages.inbound.poFieldExpectedDate}
              </Label>
              <Input
                id="expectedDate"
                type="date"
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="notes">{messages.inbound.poFieldNotes}</Label>
              <Input
                id="notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-4 p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                {messages.inbound.poItemsHeading}
              </h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addLine}
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                {messages.inbound.poAddLine}
              </Button>
            </div>

            <div className="space-y-3">
              {lines.map((line) => {
                const selectedProd = productById.get(line.productId);
                const uoms = selectedProd?.uoms ?? [line.uomCode];
                return (
                  <div
                    key={line.key}
                    className="grid grid-cols-1 gap-3 rounded-lg border border-border p-3 sm:grid-cols-12 sm:items-end"
                  >
                    <div className="space-y-1 sm:col-span-5">
                      <Label>{messages.inbound.poFieldProduct}</Label>
                      <SearchableSelect
                        options={productOptions}
                        value={line.productId}
                        onChange={(val) =>
                          updateLine(line.key, { productId: val })
                        }
                        ariaLabel={messages.inbound.poFieldProduct}
                      />
                    </div>

                    <div className="space-y-1 sm:col-span-2">
                      <Label>{messages.inbound.poFieldUom}</Label>
                      <select
                        required
                        value={line.uomCode}
                        onChange={(e) =>
                          updateLine(line.key, { uomCode: e.target.value })
                        }
                        className="h-9 w-full rounded-md border border-input bg-input-bg px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {uoms.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1 sm:col-span-2">
                      <Label>{messages.inbound.poFieldQty}</Label>
                      <Input
                        type="number"
                        step={isFractionalUom(line.uomCode) ? "any" : "1"}
                        min={isFractionalUom(line.uomCode) ? "0.000001" : "1"}
                        required
                        value={line.orderedQty}
                        onChange={(e) =>
                          updateLine(line.key, { orderedQty: e.target.value })
                        }
                      />
                    </div>

                    <div className="space-y-1 sm:col-span-2">
                      <Label>{messages.inbound.poFieldUnitPrice}</Label>
                      <Input
                        type="number"
                        step="any"
                        min="0"
                        value={line.unitPrice}
                        onChange={(e) =>
                          updateLine(line.key, { unitPrice: e.target.value })
                        }
                      />
                    </div>

                    <div className="sm:col-span-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={lines.length <= 1}
                        onClick={() => removeLine(line.key)}
                        aria-label={messages.inbound.poRemoveLine}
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
              initialPo
                ? `/inbound/purchase-orders/${initialPo.id}`
                : "/inbound/purchase-orders"
            }
            className="inline-flex h-9 items-center rounded-md border border-border px-4 text-sm font-medium text-foreground hover:bg-accent"
          >
            {messages.common.cancel}
          </Link>
          <Button type="submit" disabled={submitting}>
            {submitting
              ? messages.common.saving
              : initialPo
                ? messages.common.save
                : messages.inbound.poSubmitCreate}
          </Button>
        </div>
      </form>
    </div>
  );
}

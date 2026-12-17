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
import {
  RETURN_TYPE_VALUES,
  type ReturnTypeValue,
} from "@/server/modules/inventory-control/inventory-control.schema";

export function NewReturnClient({
  warehouses,
  locations,
  products,
  salesOrders,
  suppliers = [],
  canCreateSupplierReturn = true,
}: {
  warehouses: Array<{ id: string; code: string; name: string }>;
  locations: Array<{ id: string; warehouseId: string; code: string; name: string; type: string }>;
  products: Array<{ id: string; sku: string; name: string; baseUom: string }>;
  salesOrders: Array<{
    id: string;
    code: string;
    warehouseId: string;
    customer: { id: string; name: string };
  }>;
  suppliers?: Array<{ id: string; code: string; name: string }>;
  canCreateSupplierReturn?: boolean;
}) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const toast = useToast();
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id ?? "");
  const [type, setType] = useState<ReturnTypeValue>("CUSTOMER_RETURN");
  const [salesOrderId, setSalesOrderId] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const supplierOptions = useMemo(
    () => [
      { value: "", label: "—" },
      ...suppliers.map((s) => ({ value: s.id, label: `${s.code} — ${s.name}` })),
    ],
    [suppliers],
  );
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");

  const whLocations = useMemo(
    () => locations.filter((l) => l.warehouseId === warehouseId),
    [locations, warehouseId],
  );
  const [receivingLocationId, setReceivingLocationId] = useState(
    () =>
      whLocations.find((l) => l.type === "RECEIVING" || l.type === "QUARANTINE")
        ?.id ??
      whLocations[0]?.id ??
      "",
  );

  const [lines, setLines] = useState([
    { key: 1, productId: products[0]?.id ?? "", returnedBaseQty: "1" },
  ]);
  const [nextKey, setNextKey] = useState(2);
  const { submitting, run: runSubmit } = useSubmitLock();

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
  const soOptions = useMemo(
    () => [
      { value: "", label: "—" },
      ...salesOrders
        .filter((s) => s.warehouseId === warehouseId)
        .map((s) => ({ value: s.id, label: `${s.code} — ${s.customer.name}` })),
    ],
    [salesOrders, warehouseId],
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const matchedSo = salesOrders.find((s) => s.id === salesOrderId);

    await runSubmit(
      async () => {
        try {
          const res = await fetch("/api/v1/returns", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": crypto.randomUUID(),
            },
            body: JSON.stringify({
              warehouseId,
              type,
              receivingLocationId,
              salesOrderId:
                type === "CUSTOMER_RETURN" ? salesOrderId || null : null,
              customerId:
                type === "CUSTOMER_RETURN"
                  ? matchedSo?.customer.id ?? null
                  : null,
              supplierId:
                type === "SUPPLIER_RETURN" ? supplierId || null : null,
              reason: reason.trim(),
              notes: notes.trim() || null,
              items: lines.map((l) => ({
                productId: l.productId,
                returnedBaseQty: Number(l.returnedBaseQty),
              })),
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            toast.error(
              data?.error?.message ?? messages.inventoryControl.retCreateError,
            );
            return false;
          }
          toast.success(messages.toasts.returnCreated);
          const createdId = data?.returnOrder?.id;
          router.push(
            createdId ? `/inventory/returns/${createdId}` : "/inventory/returns",
          );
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
      <div className="space-y-1">
        <Link
          href="/inventory/returns"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {messages.inventoryControl.retBack}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">
          {messages.inventoryControl.retCreateTitle}
        </h1>
      </div>


      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardContent className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{messages.inventoryControl.retColWarehouse}</Label>
              <SearchableSelect
                value={warehouseId}
                onChange={(nextWh) => {
                  setWarehouseId(nextWh);
                  const locs = locations.filter((l) => l.warehouseId === nextWh);
                  setReceivingLocationId(
                    locs.find((l) => l.type === "RECEIVING" || l.type === "QUARANTINE")
                      ?.id ??
                      locs[0]?.id ??
                      "",
                  );
                  setSalesOrderId("");
                }}
                options={whOptions}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ret-type">
                {messages.inventoryControl.retFieldType}
              </Label>
              <select
                id="ret-type"
                value={type}
                onChange={(e) => {
                  const nextType = e.target.value as ReturnTypeValue;
                  setType(nextType);
                  if (nextType === "SUPPLIER_RETURN") {
                    setSalesOrderId("");
                  } else {
                    setSupplierId("");
                  }
                }}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {RETURN_TYPE_VALUES.filter(
                  (t) => canCreateSupplierReturn || t === "CUSTOMER_RETURN",
                ).map((t) => (
                  <option key={t} value={t}>
                    {messages.inventoryControl.retTypeLabels[t]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label>{messages.inventoryControl.retFieldReceivingLoc}</Label>
              <SearchableSelect
                value={receivingLocationId}
                onChange={setReceivingLocationId}
                options={locOptions}
              />
            </div>

            {type === "CUSTOMER_RETURN" ? (
              <div className="space-y-1.5">
                <Label>{messages.inventoryControl.retFieldSalesOrder}</Label>
                <SearchableSelect
                  value={salesOrderId}
                  onChange={setSalesOrderId}
                  options={soOptions}
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label>{messages.inbound.poFieldSupplier}</Label>
                <SearchableSelect
                  value={supplierId}
                  onChange={setSupplierId}
                  options={supplierOptions}
                />
              </div>
            )}

            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="ret-reason">
                {messages.inventoryControl.retFieldReason}
              </Label>
              <Input
                id="ret-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
                minLength={3}
                maxLength={500}
              />
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="ret-notes">{messages.outbound.soFieldNotes}</Label>
              <Input
                id="ret-notes"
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
                onClick={() => {
                  setLines((prev) => [
                    ...prev,
                    {
                      key: nextKey,
                      productId: products[0]?.id ?? "",
                      returnedBaseQty: "1",
                    },
                  ]);
                  setNextKey((k) => k + 1);
                }}
              >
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
                  <div className="space-y-1 md:col-span-8">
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
                  <div className="space-y-1 md:col-span-3">
                    <Label className="text-xs">
                      {messages.inventoryControl.retFieldQty}
                    </Label>
                    <Input
                      type="number"
                      min="0.001"
                      step="any"
                      value={line.returnedBaseQty}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((l) =>
                            l.key === line.key
                              ? { ...l, returnedBaseQty: e.target.value }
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
            href="/inventory/returns"
            className="inline-flex h-9 items-center rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-accent"
          >
            {messages.common.cancel}
          </Link>
          <Button type="submit" disabled={submitting}>
            {submitting
              ? messages.common.saving
              : messages.inventoryControl.retSubmitCreate}
          </Button>
        </div>
      </form>
    </div>
  );
}

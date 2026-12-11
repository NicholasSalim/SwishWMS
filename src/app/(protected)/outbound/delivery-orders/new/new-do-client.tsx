"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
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

interface EligibleSo {
  id: string;
  code: string;
  warehouse: { id: string; code: string; name: string };
  customer: { id: string; code: string; name: string };
  items: Array<{
    id: string;
    product: { id: string; sku: string; name: string; baseUom: string };
    freeReservedBaseQty: number;
  }>;
}

interface StagingLocation {
  id: string;
  warehouseId: string;
  code: string;
  name: string;
}

export function NewDoClient({
  salesOrders,
  stagingLocations,
  defaultSalesOrderId,
}: {
  salesOrders: EligibleSo[];
  stagingLocations: StagingLocation[];
  defaultSalesOrderId?: string;
}) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const toast = useToast();
  const initialSo =
    salesOrders.find((s) => s.id === defaultSalesOrderId) ?? salesOrders[0];

  const [salesOrderId, setSalesOrderId] = useState(initialSo?.id ?? "");
  const selectedSo = useMemo(
    () => salesOrders.find((s) => s.id === salesOrderId) ?? null,
    [salesOrders, salesOrderId],
  );

  const warehouseStagingOptions = useMemo(() => {
    if (!selectedSo) return [];
    return stagingLocations
      .filter((loc) => loc.warehouseId === selectedSo.warehouse.id)
      .map((loc) => ({ value: loc.id, label: `${loc.code} — ${loc.name}` }));
  }, [stagingLocations, selectedSo]);

  const [stagingLocationId, setStagingLocationId] = useState(
    () =>
      stagingLocations.find((l) => l.warehouseId === initialSo?.warehouse.id)
        ?.id ?? "",
  );
  const [notes, setNotes] = useState("");
  const [qtyByItem, setQtyByItem] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    if (initialSo) {
      for (const it of initialSo.items) {
        map[it.id] = String(it.freeReservedBaseQty);
      }
    }
    return map;
  });
  const [error, setError] = useState<string | null>(null);
  const { submitting, run: runSubmit } = useSubmitLock();

  const soOptions = useMemo(
    () =>
      salesOrders.map((s) => ({
        value: s.id,
        label: `${s.code} — ${s.customer.name} (${s.warehouse.code})`,
      })),
    [salesOrders],
  );

  function handleSelectSo(nextId: string) {
    setSalesOrderId(nextId);
    const nextSo = salesOrders.find((s) => s.id === nextId);
    if (nextSo) {
      const nextLoc = stagingLocations.find(
        (l) => l.warehouseId === nextSo.warehouse.id,
      );
      setStagingLocationId(nextLoc?.id ?? "");
      const map: Record<string, string> = {};
      for (const it of nextSo.items) {
        map[it.id] = String(it.freeReservedBaseQty);
      }
      setQtyByItem(map);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSo || !stagingLocationId) {
      setError(messages.outbound.doCreateError);
      return;
    }

    const items = selectedSo.items
      .map((it) => ({
        salesOrderItemId: it.id,
        requestedBaseQty: Number(qtyByItem[it.id] ?? "0"),
      }))
      .filter((i) => i.requestedBaseQty > 0);

    if (items.length === 0) {
      setError(messages.outbound.doCreateError);
      return;
    }

    await runSubmit(
      async () => {
        setError(null);
        try {
          const res = await fetch("/api/v1/delivery-orders", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": crypto.randomUUID(),
            },
            body: JSON.stringify({
              salesOrderId: selectedSo.id,
              stagingLocationId,
              notes: notes.trim() || null,
              items,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            setError(data?.error?.message ?? messages.outbound.doCreateError);
            return false;
          }
          toast.success(messages.toasts.doCreated);
          const createdId = data?.deliveryOrder?.id;
          router.push(
            createdId
              ? `/outbound/delivery-orders/${createdId}`
              : "/outbound/delivery-orders",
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
          href="/outbound/delivery-orders"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {messages.outbound.doBackToList}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">
          {messages.outbound.doCreateTitle}
        </h1>
      </div>

      {salesOrders.length === 0 ? (
        <Alert variant="default">{messages.outbound.doNoEligibleSo}</Alert>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          {error ? <Alert variant="error">{error}</Alert> : null}

          <Card>
            <CardContent className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{messages.outbound.doFieldSalesOrder}</Label>
                <SearchableSelect
                  value={salesOrderId}
                  onChange={handleSelectSo}
                  options={soOptions}
                />
              </div>

              <div className="space-y-1.5">
                <Label>{messages.outbound.doFieldStagingLocation}</Label>
                <SearchableSelect
                  value={stagingLocationId}
                  onChange={setStagingLocationId}
                  options={warehouseStagingOptions}
                />
              </div>

              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="do-notes">
                  {messages.outbound.doFieldNotes}
                </Label>
                <Input
                  id="do-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={1000}
                />
              </div>
            </CardContent>
          </Card>

          {selectedSo ? (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">
                        {messages.outbound.soFieldProduct}
                      </th>
                      <th className="px-4 py-3 font-medium">
                        {messages.outbound.soColReserved}
                      </th>
                      <th className="px-4 py-3 font-medium">
                        {messages.outbound.doColRequested}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {selectedSo.items.map((item) => {
                      const fractional = isFractionalUom(item.product.baseUom);
                      return (
                        <tr key={item.id}>
                          <td className="px-4 py-3">
                            <div className="font-medium">{item.product.name}</div>
                            <div className="font-mono text-xs text-muted-foreground">
                              {item.product.sku}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs">
                            {formatNumberId(item.freeReservedBaseQty)}{" "}
                            {item.product.baseUom}
                          </td>
                          <td className="px-4 py-3">
                            <Input
                              type="number"
                              min="0"
                              max={item.freeReservedBaseQty}
                              step={fractional ? "any" : "1"}
                              value={qtyByItem[item.id] ?? "0"}
                              onChange={(e) =>
                                setQtyByItem((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                              className="max-w-[140px]"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : null}

          <div className="flex justify-end gap-2">
            <Link
              href="/outbound/delivery-orders"
              className="inline-flex h-9 items-center rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-accent"
            >
              {messages.common.cancel}
            </Link>
            <Button type="submit" disabled={submitting}>
              {submitting
                ? messages.common.saving
                : messages.outbound.doSubmitCreate}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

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
import {
  STOCK_COUNT_TYPE_VALUES,
  type StockCountTypeValue,
} from "@/server/modules/inventory-control/inventory-control.schema";

export function NewStockCountClient({
  warehouses,
}: {
  warehouses: Array<{ id: string; code: string; name: string }>;
}) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const toast = useToast();
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id ?? "");
  const [type, setType] = useState<StockCountTypeValue>("CYCLE_COUNT");
  const [isBlind, setIsBlind] = useState(true);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { submitting, run: runSubmit } = useSubmitLock();

  const whOptions = useMemo(
    () => warehouses.map((w) => ({ value: w.id, label: `${w.code} — ${w.name}` })),
    [warehouses],
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await runSubmit(
      async () => {
        setError(null);
        try {
          const res = await fetch("/api/v1/stock-counts", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": crypto.randomUUID(),
            },
            body: JSON.stringify({
              warehouseId,
              type,
              isBlind,
              notes: notes.trim() || null,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            setError(
              data?.error?.message ?? messages.inventoryControl.cntCreateError,
            );
            return false;
          }
          toast.success(messages.toasts.stockCountCreated);
          const createdId = data?.stockCount?.id;
          router.push(
            createdId
              ? `/inventory/stock-counts/${createdId}`
              : "/inventory/stock-counts",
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
          href="/inventory/stock-counts"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {messages.inventoryControl.cntBack}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">
          {messages.inventoryControl.cntCreateTitle}
        </h1>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardContent className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{messages.inventoryControl.cntColWarehouse}</Label>
              <SearchableSelect
                value={warehouseId}
                onChange={setWarehouseId}
                options={whOptions}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cnt-type">
                {messages.inventoryControl.cntFieldType}
              </Label>
              <select
                id="cnt-type"
                value={type}
                onChange={(e) => setType(e.target.value as StockCountTypeValue)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {STOCK_COUNT_TYPE_VALUES.map((t) => (
                  <option key={t} value={t}>
                    {messages.inventoryControl.cntTypeLabels[t]}
                  </option>
                ))}
              </select>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground md:col-span-2">
              <input
                type="checkbox"
                checked={isBlind}
                onChange={(e) => setIsBlind(e.target.checked)}
                className="h-4 w-4 rounded border-input"
              />
              {messages.inventoryControl.cntFieldBlind}
            </label>

            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="cnt-notes">{messages.outbound.soFieldNotes}</Label>
              <Input
                id="cnt-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={1000}
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end gap-2">
          <Link
            href="/inventory/stock-counts"
            className="inline-flex h-9 items-center rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-accent"
          >
            {messages.common.cancel}
          </Link>
          <Button type="submit" disabled={submitting}>
            {submitting
              ? messages.common.saving
              : messages.inventoryControl.cntSubmitCreate}
          </Button>
        </div>
      </form>
    </div>
  );
}

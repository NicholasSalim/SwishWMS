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

interface DeliveryOption {
  id: string;
  code: string;
  warehouseId: string;
  warehouseCode: string;
  poCode: string;
  supplierName: string;
}

interface LocationOption {
  id: string;
  warehouseId: string;
  code: string;
  name: string;
  type: "RECEIVING" | "QUARANTINE" | string;
}

export function NewReceivingClient({
  deliveries,
  locations,
  preselectedDeliveryId,
}: {
  deliveries: DeliveryOption[];
  locations: LocationOption[];
  preselectedDeliveryId?: string;
}) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const toast = useToast();

  const defaultDelivery =
    deliveries.find((d) => d.id === preselectedDeliveryId) ?? deliveries[0];

  const [deliveryId, setDeliveryId] = useState(defaultDelivery?.id ?? "");
  const selectedDelivery = deliveries.find((d) => d.id === deliveryId);

  const deliveryOptions = useMemo(
    () =>
      deliveries.map((d) => ({
        value: d.id,
        label: d.code,
        sublabel: `${d.warehouseCode} · ${d.poCode} — ${d.supplierName}`,
        keywords: `${d.code} ${d.poCode} ${d.supplierName} ${d.warehouseCode}`,
      })),
    [deliveries],
  );

  const receivingLocs = useMemo(
    () =>
      locations.filter(
        (l) =>
          l.warehouseId === selectedDelivery?.warehouseId &&
          l.type === "RECEIVING",
      ),
    [locations, selectedDelivery?.warehouseId],
  );
  const quarantineLocs = useMemo(
    () =>
      locations.filter(
        (l) =>
          l.warehouseId === selectedDelivery?.warehouseId &&
          l.type === "QUARANTINE",
      ),
    [locations, selectedDelivery?.warehouseId],
  );

  const [receivingLocationId, setReceivingLocationId] = useState(
    receivingLocs[0]?.id ?? "",
  );
  const [quarantineLocationId, setQuarantineLocationId] = useState(
    quarantineLocs[0]?.id ?? "",
  );
  const [notes, setNotes] = useState("");
  const { submitting, run: runSubmit } = useSubmitLock();
  const [error, setError] = useState<string | null>(null);

  function handleDeliveryChange(nextId: string) {
    setDeliveryId(nextId);
    const nextDel = deliveries.find((d) => d.id === nextId);
    if (nextDel) {
      const nextRcv = locations.find(
        (l) => l.warehouseId === nextDel.warehouseId && l.type === "RECEIVING",
      );
      const nextQrt = locations.find(
        (l) => l.warehouseId === nextDel.warehouseId && l.type === "QUARANTINE",
      );
      setReceivingLocationId(nextRcv?.id ?? "");
      setQuarantineLocationId(nextQrt?.id ?? "");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await runSubmit(
      async (idempotencyKey) => {
        setError(null);
        try {
          const res = await fetch("/api/v1/receivings", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": idempotencyKey,
            },
            body: JSON.stringify({
              inboundDeliveryId: deliveryId,
              receivingLocationId,
              quarantineLocationId: quarantineLocationId || null,
              notes: notes.trim() || null,
            }),
          });
          const payload = (await res.json()) as {
            receiving?: { id: string };
            error?: { message?: string };
          };
          if (!res.ok || !payload.receiving) {
            setError(payload.error?.message ?? messages.inbound.rcvCreateError);
            return false;
          }
          toast.success(messages.toasts.receivingCreated);
          router.push(`/inbound/receiving/${payload.receiving.id}`);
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
      <div>
        <Link
          href="/inbound/receiving"
          className="mb-2 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {messages.inbound.rcvBackToList}
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">
          {messages.inbound.rcvCreateTitle}
        </h1>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      {deliveries.length === 0 ? (
        <Alert variant="default">{messages.inbound.rcvNoEligibleDelivery}</Alert>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          <Card>
            <CardContent className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="deliveryId">
                  {messages.inbound.rcvFieldDelivery}
                </Label>
                <SearchableSelect
                  id="deliveryId"
                  options={deliveryOptions}
                  value={deliveryId}
                  onChange={handleDeliveryChange}
                  ariaLabel={messages.inbound.rcvFieldDelivery}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="receivingLocationId">
                  {messages.inbound.rcvFieldLocation}
                </Label>
                <select
                  id="receivingLocationId"
                  required
                  value={receivingLocationId}
                  onChange={(e) => setReceivingLocationId(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-input-bg px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {receivingLocs.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.code} — {loc.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="quarantineLocationId">
                  {messages.inbound.rcvFieldQuarantine}
                </Label>
                <select
                  id="quarantineLocationId"
                  value={quarantineLocationId}
                  onChange={(e) => setQuarantineLocationId(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-input-bg px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">{messages.inbound.rcvNoQuarantine}</option>
                  {quarantineLocs.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.code} — {loc.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="notes">{messages.inbound.delFieldNotes}</Label>
                <Input
                  id="notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          <div className="flex items-center justify-end gap-2">
            <Link
              href="/inbound/receiving"
              className="inline-flex h-9 items-center rounded-md border border-border px-4 text-sm font-medium text-foreground hover:bg-accent"
            >
              {messages.common.cancel}
            </Link>
            <Button type="submit" disabled={submitting || !receivingLocationId}>
              {submitting
                ? messages.common.saving
                : messages.inbound.rcvSubmitCreate}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

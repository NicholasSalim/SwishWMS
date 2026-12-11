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

interface EligibleDo {
  id: string;
  code: string;
  warehouse: { id: string; code: string; name: string };
  customerName: string;
  soCode: string;
  packageCount: number;
}

interface DispatchLocation {
  id: string;
  warehouseId: string;
  code: string;
  name: string;
}

export function NewShipmentClient({
  deliveryOrders,
  dispatchLocations,
  defaultDeliveryOrderId,
}: {
  deliveryOrders: EligibleDo[];
  dispatchLocations: DispatchLocation[];
  defaultDeliveryOrderId?: string;
}) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const toast = useToast();
  const initialDo =
    deliveryOrders.find((d) => d.id === defaultDeliveryOrderId) ??
    deliveryOrders[0];

  const [deliveryOrderId, setDeliveryOrderId] = useState(initialDo?.id ?? "");
  const selectedDo = useMemo(
    () => deliveryOrders.find((d) => d.id === deliveryOrderId) ?? null,
    [deliveryOrders, deliveryOrderId],
  );

  const [dispatchLocationId, setDispatchLocationId] = useState(
    () =>
      dispatchLocations.find((l) => l.warehouseId === initialDo?.warehouse.id)
        ?.id ?? "",
  );
  const [carrierName, setCarrierName] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [driverName, setDriverName] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { submitting, run: runSubmit } = useSubmitLock();

  const doOptions = useMemo(
    () =>
      deliveryOrders.map((d) => ({
        value: d.id,
        label: `${d.code} — ${d.customerName} (${d.packageCount} pkg)`,
      })),
    [deliveryOrders],
  );

  const dockOptions = useMemo(() => {
    if (!selectedDo) return [];
    return dispatchLocations
      .filter((l) => l.warehouseId === selectedDo.warehouse.id)
      .map((l) => ({ value: l.id, label: `${l.code} — ${l.name}` }));
  }, [dispatchLocations, selectedDo]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!deliveryOrderId) return;

    await runSubmit(
      async () => {
        setError(null);
        try {
          const res = await fetch("/api/v1/shipments", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": crypto.randomUUID(),
            },
            body: JSON.stringify({
              deliveryOrderId,
              dispatchLocationId: dispatchLocationId || null,
              carrierName: carrierName.trim() || null,
              vehicleNumber: vehicleNumber.trim() || null,
              driverName: driverName.trim() || null,
              driverPhone: driverPhone.trim() || null,
              trackingNumber: trackingNumber.trim() || null,
              notes: notes.trim() || null,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            setError(data?.error?.message ?? messages.outbound.shipCreateError);
            return false;
          }
          toast.success(messages.toasts.shipmentCreated);
          const createdId = data?.shipment?.id;
          router.push(
            createdId ? `/outbound/shipments/${createdId}` : "/outbound/shipments",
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
          href="/outbound/shipments"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {messages.outbound.shipBackToList}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">
          {messages.outbound.shipCreateTitle}
        </h1>
      </div>

      {deliveryOrders.length === 0 ? (
        <Alert variant="default">{messages.outbound.shipNoEligibleDo}</Alert>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          {error ? <Alert variant="error">{error}</Alert> : null}

          <Card>
            <CardContent className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{messages.outbound.shipFieldDo}</Label>
                <SearchableSelect
                  value={deliveryOrderId}
                  onChange={(nextId) => {
                    setDeliveryOrderId(nextId);
                    const nextDo = deliveryOrders.find((d) => d.id === nextId);
                    if (nextDo) {
                      setDispatchLocationId(
                        dispatchLocations.find(
                          (l) => l.warehouseId === nextDo.warehouse.id,
                        )?.id ?? "",
                      );
                    }
                  }}
                  options={doOptions}
                />
              </div>

              <div className="space-y-1.5">
                <Label>{messages.outbound.shipFieldDispatchLoc}</Label>
                <SearchableSelect
                  value={dispatchLocationId}
                  onChange={setDispatchLocationId}
                  options={dockOptions}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ship-carrier">{messages.outbound.shipFieldCarrier}</Label>
                <Input id="ship-carrier" value={carrierName} onChange={(e) => setCarrierName(e.target.value)} placeholder="JNE / Armada Internal" />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ship-vehicle">{messages.outbound.shipFieldVehicle}</Label>
                <Input id="ship-vehicle" value={vehicleNumber} onChange={(e) => setVehicleNumber(e.target.value)} placeholder="B 9123 KDA" />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ship-driver">{messages.outbound.shipFieldDriver}</Label>
                <Input id="ship-driver" value={driverName} onChange={(e) => setDriverName(e.target.value)} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ship-phone">{messages.outbound.shipFieldDriverPhone}</Label>
                <Input id="ship-phone" value={driverPhone} onChange={(e) => setDriverPhone(e.target.value)} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ship-tracking">{messages.outbound.shipFieldTracking}</Label>
                <Input id="ship-tracking" value={trackingNumber} onChange={(e) => setTrackingNumber(e.target.value)} />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ship-notes">{messages.outbound.soFieldNotes}</Label>
                <Input id="ship-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
            </CardContent>
          </Card>

          <div className="flex justify-end gap-2">
            <Link
              href="/outbound/shipments"
              className="inline-flex h-9 items-center rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-accent"
            >
              {messages.common.cancel}
            </Link>
            <Button type="submit" disabled={submitting}>
              {submitting
                ? messages.common.saving
                : messages.outbound.shipSubmitCreate}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

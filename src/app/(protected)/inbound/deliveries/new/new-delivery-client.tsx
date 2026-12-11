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

interface EligiblePoOption {
  id: string;
  code: string;
  warehouseCode: string;
  supplierName: string;
}

export function NewDeliveryClient({
  eligiblePos,
  preselectedPoId,
}: {
  eligiblePos: EligiblePoOption[];
  preselectedPoId?: string;
}) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const toast = useToast();
  const defaultPoId =
    eligiblePos.find((p) => p.id === preselectedPoId)?.id ??
    eligiblePos[0]?.id ??
    "";

  const [purchaseOrderId, setPurchaseOrderId] = useState(defaultPoId);
  const [status, setStatus] = useState<"SCHEDULED" | "ARRIVED">("SCHEDULED");
  const [supplierDeliveryNote, setSupplierDeliveryNote] = useState("");
  const [carrierName, setCarrierName] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [notes, setNotes] = useState("");
  const { submitting, run: runSubmit } = useSubmitLock();
  const [error, setError] = useState<string | null>(null);

  const poOptions = useMemo(
    () =>
      eligiblePos.map((po) => ({
        value: po.id,
        label: po.code,
        sublabel: `${po.warehouseCode} · ${po.supplierName}`,
        keywords: `${po.code} ${po.warehouseCode} ${po.supplierName}`,
      })),
    [eligiblePos],
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await runSubmit(
      async (idempotencyKey) => {
        setError(null);
        try {
          const res = await fetch("/api/v1/inbound-deliveries", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": idempotencyKey,
            },
            body: JSON.stringify({
              purchaseOrderId,
              status,
              supplierDeliveryNote: supplierDeliveryNote.trim() || null,
              carrierName: carrierName.trim() || null,
              vehicleNumber: vehicleNumber.trim() || null,
              notes: notes.trim() || null,
            }),
          });
          const payload = (await res.json()) as { error?: { message?: string } };
          if (!res.ok) {
            setError(payload.error?.message ?? messages.inbound.delCreateError);
            return false;
          }
          toast.success(messages.toasts.deliveryCreated);
          router.push("/inbound/deliveries");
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
          href="/inbound/deliveries"
          className="mb-2 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {messages.inbound.delBackToList}
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">
          {messages.inbound.delCreateTitle}
        </h1>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      {eligiblePos.length === 0 ? (
        <Alert variant="default">{messages.inbound.delNoEligiblePo}</Alert>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          <Card>
            <CardContent className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="purchaseOrderId">
                  {messages.inbound.delFieldPo}
                </Label>
                <SearchableSelect
                  id="purchaseOrderId"
                  options={poOptions}
                  value={purchaseOrderId}
                  onChange={setPurchaseOrderId}
                  ariaLabel={messages.inbound.delFieldPo}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="status">{messages.inbound.delFieldStatus}</Label>
                <select
                  id="status"
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value as "SCHEDULED" | "ARRIVED")
                  }
                  className="h-9 w-full rounded-md border border-input bg-input-bg px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="SCHEDULED">
                    {messages.inbound.delStatusLabels.SCHEDULED}
                  </option>
                  <option value="ARRIVED">
                    {messages.inbound.delStatusLabels.ARRIVED}
                  </option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="supplierDeliveryNote">
                  {messages.inbound.delFieldSupplierNote}
                </Label>
                <Input
                  id="supplierDeliveryNote"
                  placeholder="SJ-SUP-2026-001"
                  value={supplierDeliveryNote}
                  onChange={(e) => setSupplierDeliveryNote(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="carrierName">
                  {messages.inbound.delFieldCarrier}
                </Label>
                <Input
                  id="carrierName"
                  placeholder="PT Logistik Nusantara"
                  value={carrierName}
                  onChange={(e) => setCarrierName(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="vehicleNumber">
                  {messages.inbound.delFieldVehicle}
                </Label>
                <Input
                  id="vehicleNumber"
                  placeholder="B 9123 XYZ"
                  value={vehicleNumber}
                  onChange={(e) => setVehicleNumber(e.target.value)}
                />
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
              href="/inbound/deliveries"
              className="inline-flex h-9 items-center rounded-md border border-border px-4 text-sm font-medium text-foreground hover:bg-accent"
            >
              {messages.common.cancel}
            </Link>
            <Button type="submit" disabled={submitting}>
              {submitting
                ? messages.common.saving
                : messages.inbound.delSubmitCreate}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

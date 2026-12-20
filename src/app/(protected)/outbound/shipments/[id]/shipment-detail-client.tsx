"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Printer,
  ScanBarcode,
  Truck,
} from "lucide-react";
import { BarcodeScannerInput } from "@/components/barcode/barcode-scanner-input";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { useSubmitLock } from "@/hooks/use-submit-lock";
import { formatDateTimeId, formatNumberId } from "@/lib/format";
import {
  POD_STATUS_VALUES,
  type PodStatusValue,
  type ShipmentStatusValue,
} from "@/server/modules/outbound/outbound.schema";

interface ShipmentDetailProps {
  shipment: {
    id: string;
    code: string;
    suratJalanCode: string;
    status: ShipmentStatusValue;
    carrierName: string | null;
    vehicleNumber: string | null;
    driverName: string | null;
    driverPhone: string | null;
    trackingNumber: string | null;
    notes: string | null;
    warehouse: { id: string; code: string; name: string; address: string | null };
    dispatchedAt: string | null;
    createdAt: string;
    deliveryOrder: {
      id: string;
      code: string;
      salesOrder: {
        id: string;
        code: string;
        customerPoRef: string | null;
        customer: {
          code: string;
          name: string;
          contactName: string | null;
          phone: string | null;
          address: string | null;
        };
      };
      items: Array<{
        id: string;
        product: { id: string; sku: string; name: string; baseUom: string };
        requestedBaseQty: number;
        packedBaseQty: number;
        dispatchedBaseQty: number;
      }>;
      packages: Array<{
        id: string;
        code: string;
        weightKg: number;
        lengthCm: number | null;
        widthCm: number | null;
        heightCm: number | null;
        verifiedAt: string | null;
      }>;
    };
    pod: {
      id: string;
      status: PodStatusValue;
      recipientName: string;
      recipientTitle: string | null;
      receivedAt: string;
      notes: string | null;
      recordedBy: { employeeCode: string; fullName: string };
    } | null;
  };
  canDispatch: boolean;
  canScan: boolean;
}

export function ShipmentDetailClient({
  shipment: s,
  canDispatch,
  canScan,
}: ShipmentDetailProps) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const confirm = useConfirm();
  const toast = useToast();
  const { submitting: busy, run: runLock } = useSubmitLock();

  const [pkgCodeInput, setPkgCodeInput] = useState("");
  const [podStatus, setPodStatus] = useState<PodStatusValue>("DELIVERED");
  const [recipientName, setRecipientName] = useState("");
  const [recipientTitle, setRecipientTitle] = useState("");
  const [receivedAt, setReceivedAt] = useState(() => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  });
  const [podNotes, setPodNotes] = useState("");
  const [scanNotice, setScanNotice] = useState<string | null>(null);

  // Refresh default receivedAt when shipment transitions to DISPATCHED so POD submission
  // never fails with a stale pre-dispatch timestamp.
  useEffect(() => {
    if (s.status !== "DISPATCHED") return;
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    setReceivedAt(
      `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`,
    );
  }, [s.status, s.dispatchedAt]);

  const allPackagesVerified =
    s.deliveryOrder.packages.length > 0 &&
    s.deliveryOrder.packages.every((p) => p.verifiedAt !== null);

  async function verifyPackageByCode(code: string) {
    const trimmed = code.trim();
    if (!trimmed) return;

    await runLock(async () => {
      setScanNotice(null);
      try {
        const res = await fetch(`/api/v1/shipments/${s.id}/verify-package`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({ packageCode: trimmed }),
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data?.error?.message ?? messages.outbound.shipVerifyError);
          return false;
        }
        toast.success(messages.toasts.packageVerified);
        setPkgCodeInput("");
        router.refresh();
        return true;
      } catch {
        toast.error(messages.common.networkError);
        return false;
      }
    });
  }

  async function handleVerifyPackage(e: React.FormEvent) {
    e.preventDefault();
    await verifyPackageByCode(pkgCodeInput);
  }

  async function handleDispatch() {
    const ok = await confirm({
      title: messages.outbound.shipDispatchButton,
      description: messages.outbound.shipDispatchConfirm
        .replace("{code}", s.code)
        .replace("{sj}", s.suratJalanCode),
      confirmLabel: messages.outbound.shipDispatchButton,
      cancelLabel: messages.common.cancel,
    });
    if (!ok) return;

    await runLock(async () => {
      try {
        const res = await fetch(`/api/v1/shipments/${s.id}/dispatch`, {
          method: "POST",
          headers: { "Idempotency-Key": crypto.randomUUID() },
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data?.error?.message ?? messages.outbound.shipDispatchError);
          return false;
        }
        toast.success(messages.toasts.shipmentDispatched);
        router.refresh();
        return true;
      } catch {
        toast.error(messages.common.networkError);
        return false;
      }
    });
  }

  async function handleRecordPod(e: React.FormEvent) {
    e.preventDefault();
    const parsedReceivedAt = new Date(receivedAt);
    if (!receivedAt || Number.isNaN(parsedReceivedAt.getTime())) {
      toast.error(messages.outbound.shipPodError);
      return;
    }
    await runLock(async () => {
      try {
        const res = await fetch(`/api/v1/shipments/${s.id}/pod`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({
            status: podStatus,
            recipientName: recipientName.trim(),
            recipientTitle: recipientTitle.trim() || null,
            receivedAt: parsedReceivedAt.toISOString(),
            notes: podNotes.trim() || null,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data?.error?.message ?? messages.outbound.shipPodError);
          return false;
        }
        toast.success(messages.toasts.podRecorded);
        router.refresh();
        return true;
      } catch {
        toast.error(messages.common.networkError);
        return false;
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 print:hidden">
        <div className="space-y-1">
          <Link
            href="/outbound/shipments"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {messages.outbound.shipBackToList}
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-2xl font-semibold tracking-tight">
              {s.suratJalanCode}
            </h1>
            <Badge>{messages.outbound.shipStatusLabels[s.status]}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {s.code} · DO:{" "}
            <Link
              href={`/outbound/delivery-orders/${s.deliveryOrder.id}`}
              className="font-mono text-foreground hover:underline"
            >
              {s.deliveryOrder.code}
            </Link>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="mr-1.5 h-4 w-4" />
            {messages.outbound.shipPrintSuratJalan}
          </Button>
          {s.status === "STAGED" && canDispatch ? (
            <Button
              onClick={handleDispatch}
              disabled={busy || !allPackagesVerified}
            >
              <Truck className="mr-1.5 h-4 w-4" />
              {messages.outbound.shipDispatchButton}
            </Button>
          ) : null}
        </div>
      </div>


      {/* Package Verification Panel (STAGED only) */}
      {s.status === "STAGED" && canDispatch ? (
        <Card className="print:hidden">
          <CardHeader className="border-b border-border py-3.5">
            <CardTitle className="flex items-center gap-2 text-base">
              <ScanBarcode className="h-4 w-4" />
              {messages.outbound.shipVerifySectionTitle}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 p-5">
            {scanNotice ? <Alert variant="default">{scanNotice}</Alert> : null}

            {canScan ? (
              <BarcodeScannerInput
                warehouseId={s.warehouse.id}
                expectedKind="PACKAGE"
                expectedDeliveryOrderId={s.deliveryOrder.id}
                label={messages.outbound.shipScanPackageLabel}
                onScanMatch={(res) => {
                  if (res.kind !== "PACKAGE") return;
                  if (res.package.verifiedAt) {
                    setScanNotice(
                      messages.outbound.shipPackageAlreadyVerified.replace(
                        "{code}",
                        res.package.code,
                      ),
                    );
                    return;
                  }
                  void verifyPackageByCode(res.package.code);
                }}
              />
            ) : (
              <form onSubmit={handleVerifyPackage} className="flex flex-col gap-2 sm:flex-row">
                <Input
                  value={pkgCodeInput}
                  onChange={(e) => setPkgCodeInput(e.target.value)}
                  placeholder={messages.outbound.shipVerifyPlaceholder}
                />
                <Button type="submit" disabled={busy}>
                  {messages.outbound.shipVerifyButton}
                </Button>
              </form>
            )}

            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              {s.deliveryOrder.packages.map((pkg) => (
                <div
                  key={pkg.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-mono font-semibold">{pkg.code}</span>
                    <span className="ml-2 text-muted-foreground">
                      {formatNumberId(pkg.weightKg)} kg
                    </span>
                  </div>
                  <Badge variant={pkg.verifiedAt ? "default" : "outline"}>
                    {pkg.verifiedAt
                      ? messages.outbound.shipVerifiedBadge
                      : messages.outbound.shipUnverifiedBadge}
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Printable Surat Jalan Document */}
      <Card className="print:border-0 print:shadow-none">
        <CardContent className="space-y-6 p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
            <div className="space-y-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                SwishWMS — {s.warehouse.name} ({s.warehouse.code})
              </div>
              <h2 className="text-xl font-bold tracking-tight">
                {messages.outbound.sjDocumentTitle}
              </h2>
              <div className="font-mono text-sm font-semibold">
                {s.suratJalanCode}
              </div>
              {s.warehouse.address ? (
                <div className="text-xs text-muted-foreground">
                  {s.warehouse.address}
                </div>
              ) : null}
            </div>
            <div className="flex flex-col items-end gap-1">
              <div className="text-xs text-muted-foreground">
                {s.dispatchedAt
                  ? formatDateTimeId(s.dispatchedAt)
                  : formatDateTimeId(s.createdAt)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 text-xs md:grid-cols-2">
            <div className="space-y-1">
              <div className="font-semibold uppercase text-muted-foreground">
                {messages.outbound.soColCustomer}
              </div>
              <div className="text-sm font-semibold">
                {s.deliveryOrder.salesOrder.customer.name}
              </div>
              <div className="font-mono text-muted-foreground">
                {s.deliveryOrder.salesOrder.customer.code}
              </div>
              {s.deliveryOrder.salesOrder.customer.address ? (
                <div>{s.deliveryOrder.salesOrder.customer.address}</div>
              ) : null}
              {s.deliveryOrder.salesOrder.customer.phone ? (
                <div>{s.deliveryOrder.salesOrder.customer.phone}</div>
              ) : null}
            </div>

            <div className="space-y-1">
              <div className="font-semibold uppercase text-muted-foreground">
                {messages.outbound.shipColCarrier}
              </div>
              <div>
                SO: <span className="font-mono">{s.deliveryOrder.salesOrder.code}</span> · DO:{" "}
                <span className="font-mono">{s.deliveryOrder.code}</span>
              </div>
              {s.carrierName ? <div>{s.carrierName}</div> : null}
              {s.vehicleNumber || s.driverName ? (
                <div>
                  {s.vehicleNumber ?? ""} {s.driverName ? `· ${s.driverName}` : ""}{" "}
                  {s.driverPhone ? `(${s.driverPhone})` : ""}
                </div>
              ) : null}
              {s.trackingNumber ? (
                <div className="font-mono">
                  {messages.outbound.shipTrackingPrefix}: {s.trackingNumber}
                </div>
              ) : null}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-y border-border bg-muted/40 uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">SKU</th>
                  <th className="px-3 py-2 font-medium">{messages.outbound.soFieldProduct}</th>
                  <th className="px-3 py-2 text-right font-medium">{messages.outbound.doColPacked}</th>
                  <th className="px-3 py-2 text-right font-medium">{messages.outbound.doColDispatched}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {s.deliveryOrder.items.map((it) => (
                  <tr key={it.id}>
                    <td className="px-3 py-2 font-mono">{it.product.sku}</td>
                    <td className="px-3 py-2 font-medium">{it.product.name}</td>
                    <td className="px-3 py-2 text-right font-mono">
                      {formatNumberId(it.packedBaseQty)} {it.product.baseUom}
                    </td>
                    <td className="px-3 py-2 text-right font-mono">
                      {formatNumberId(it.dispatchedBaseQty)} {it.product.baseUom}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Proof of Delivery Section */}
      {s.pod ? (
        <Card>
          <CardHeader className="border-b border-border py-3.5">
            <CardTitle className="flex items-center gap-2 text-base">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              {messages.outbound.shipPodTitle}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 p-5 text-sm md:grid-cols-2">
            <div>
              <div className="text-xs text-muted-foreground">
                {messages.outbound.shipPodStatus}
              </div>
              <Badge>{messages.outbound.podStatusLabels[s.pod.status]}</Badge>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">
                {messages.outbound.shipPodRecipient}
              </div>
              <div className="font-medium">
                {s.pod.recipientName}
                {s.pod.recipientTitle ? ` (${s.pod.recipientTitle})` : ""}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">
                {messages.outbound.shipPodReceivedAt}
              </div>
              <div>{formatDateTimeId(s.pod.receivedAt)}</div>
            </div>
            {s.pod.notes ? (
              <div>
                <div className="text-xs text-muted-foreground">
                  {messages.outbound.shipPodNotes}
                </div>
                <div>{s.pod.notes}</div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : s.status === "DISPATCHED" && canDispatch ? (
        <Card className="print:hidden">
          <CardHeader className="border-b border-border py-3.5">
            <CardTitle className="text-base">{messages.outbound.shipPodTitle}</CardTitle>
          </CardHeader>
          <CardContent className="p-5">
            <form onSubmit={handleRecordPod} className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="pod-status">{messages.outbound.shipPodStatus}</Label>
                <select
                  id="pod-status"
                  value={podStatus}
                  onChange={(e) => setPodStatus(e.target.value as PodStatusValue)}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {POD_STATUS_VALUES.map((st) => (
                    <option key={st} value={st}>
                      {messages.outbound.podStatusLabels[st]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pod-recipient">{messages.outbound.shipPodRecipient}</Label>
                <Input
                  id="pod-recipient"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pod-title">{messages.outbound.shipPodRecipientTitle}</Label>
                <Input
                  id="pod-title"
                  value={recipientTitle}
                  onChange={(e) => setRecipientTitle(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pod-date">{messages.outbound.shipPodReceivedAt}</Label>
                <Input
                  id="pod-date"
                  type="datetime-local"
                  value={receivedAt}
                  onChange={(e) => setReceivedAt(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="pod-notes">{messages.outbound.shipPodNotes}</Label>
                <Input
                  id="pod-notes"
                  value={podNotes}
                  onChange={(e) => setPodNotes(e.target.value)}
                />
              </div>
              <div className="md:col-span-2">
                <Button type="submit" disabled={busy}>
                  <CheckCircle2 className="mr-1.5 h-4 w-4" />
                  {messages.outbound.shipPodSubmit}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

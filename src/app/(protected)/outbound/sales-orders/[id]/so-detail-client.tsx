"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Lock,
  Pencil,
  XCircle,
} from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { useSubmitLock } from "@/hooks/use-submit-lock";
import {
  formatCurrencyIdr,
  formatDateId,
  formatDateTimeId,
  formatNumberId,
} from "@/lib/format";
import type { SalesOrderStatusValue } from "@/server/modules/outbound/outbound.schema";

type ReservationStatusValue = "ACTIVE" | "RELEASED" | "FULFILLED" | "CANCELLED";

interface SoDetailProps {
  so: {
    id: string;
    code: string;
    status: SalesOrderStatusValue;
    expectedDate: string | null;
    customerPoRef: string | null;
    notes: string | null;
    warehouse: { id: string; code: string; name: string };
    customer: {
      id: string;
      code: string;
      name: string;
      contactName: string | null;
      phone: string | null;
      address: string | null;
    };
    createdBy: { employeeCode: string; fullName: string };
    approvedBy: { employeeCode: string; fullName: string } | null;
    approvedAt: string | null;
    cancelledAt: string | null;
    createdAt: string;
    items: Array<{
      id: string;
      product: { id: string; sku: string; name: string; baseUom: string };
      uomCode: string;
      orderedQty: number;
      orderedBaseQty: number;
      reservedBaseQty: number;
      dispatchedBaseQty: number;
      unreservedBaseQty: number;
      liveAvailableBaseQty: number;
      unitPrice: number | null;
      notes: string | null;
    }>;
    reservations: Array<{
      id: string;
      referenceId: string;
      status: ReservationStatusValue;
      qty: number;
      location: { id: string; code: string; name: string; type: string };
      product: { id: string; sku: string; name: string; baseUom: string };
      releasedAt: string | null;
      createdAt: string;
    }>;
  };
  canApprove: boolean;
  canManage: boolean;
  canManageDo: boolean;
  canReserve: boolean;
}

function soBadgeVariant(
  status: SalesOrderStatusValue,
): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "APPROVED":
    case "FULFILLED":
      return "default";
    case "PARTIALLY_FULFILLED":
      return "secondary";
    case "CANCELLED":
      return "destructive";
    case "DRAFT":
      return "outline";
  }
}

function resBadgeVariant(
  status: ReservationStatusValue,
): "default" | "secondary" | "destructive" | "outline" {
  switch (status) {
    case "ACTIVE":
      return "default";
    case "FULFILLED":
      return "secondary";
    case "CANCELLED":
      return "destructive";
    case "RELEASED":
      return "outline";
  }
}

export function SoDetailClient({
  so,
  canApprove,
  canManage,
  canManageDo,
  canReserve,
}: SoDetailProps) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const confirm = useConfirm();
  const toast = useToast();
  const { submitting: busy, run: runLock } = useSubmitLock();
  const [allowPartial, setAllowPartial] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasUnreserved = so.items.some((i) => i.unreservedBaseQty > 0);
  const hasAnyDispatched = so.items.some((i) => i.dispatchedBaseQty > 0);

  async function handleApprove() {
    const ok = await confirm({
      title: messages.outbound.soApproveButton,
      description: (allowPartial
        ? messages.outbound.soApprovePartialConfirm
        : messages.outbound.soApproveConfirm
      ).replace("{code}", so.code),
      confirmLabel: messages.outbound.soApproveButton,
      cancelLabel: messages.common.cancel,
    });
    if (!ok) return;

    await runLock(async () => {
      setError(null);
      try {
        const res = await fetch(`/api/v1/sales-orders/${so.id}/approve`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({ allowPartial }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data?.error?.message ?? messages.outbound.soApproveError);
          return false;
        }
        toast.success(messages.toasts.soApproved);
        router.refresh();
        return true;
      } catch {
        setError(messages.common.networkError);
        return false;
      }
    });
  }

  async function handleReserveMore() {
    const ok = await confirm({
      title: messages.outbound.soReserveMoreButton,
      description: messages.outbound.soReserveMoreConfirm,
      confirmLabel: messages.outbound.soReserveMoreButton,
      cancelLabel: messages.common.cancel,
    });
    if (!ok) return;

    await runLock(async () => {
      setError(null);
      try {
        const res = await fetch(`/api/v1/sales-orders/${so.id}/reserve`, {
          method: "POST",
          headers: {
            "Idempotency-Key": crypto.randomUUID(),
          },
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data?.error?.message ?? messages.outbound.soReserveError);
          return false;
        }
        toast.success(messages.toasts.soStockReserved);
        router.refresh();
        return true;
      } catch {
        setError(messages.common.networkError);
        return false;
      }
    });
  }

  async function handleCancel() {
    const ok = await confirm({
      title: messages.outbound.soCancelButton,
      description: messages.outbound.soCancelConfirm.replace("{code}", so.code),
      confirmLabel: messages.outbound.soCancelButton,
      cancelLabel: messages.common.cancel,
      destructive: true,
    });
    if (!ok) return;

    await runLock(async () => {
      setError(null);
      try {
        const res = await fetch(`/api/v1/sales-orders/${so.id}/cancel`, {
          method: "POST",
          headers: {
            "Idempotency-Key": crypto.randomUUID(),
          },
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data?.error?.message ?? messages.outbound.soCancelError);
          return false;
        }
        toast.success(messages.toasts.soCancelled);
        router.refresh();
        return true;
      } catch {
        setError(messages.common.networkError);
        return false;
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/outbound/sales-orders"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {messages.outbound.soBackToList}
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-2xl font-semibold tracking-tight">
              {so.code}
            </h1>
            <Badge variant={soBadgeVariant(so.status)}>
              {messages.outbound.soStatusLabels[so.status]}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {so.warehouse.code} — {so.warehouse.name} · {so.customer.code} —{" "}
            {so.customer.name}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {so.status === "DRAFT" && canManage ? (
            <Link
              href={`/outbound/sales-orders/${so.id}/edit`}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-input bg-background px-3 text-sm font-medium hover:bg-accent"
            >
              <Pencil className="h-3.5 w-3.5" />
              {messages.outbound.soEditButton}
            </Link>
          ) : null}

          {so.status === "DRAFT" && canApprove ? (
            <Button onClick={handleApprove} disabled={busy}>
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              {messages.outbound.soApproveButton}
            </Button>
          ) : null}

          {(so.status === "APPROVED" || so.status === "PARTIALLY_FULFILLED") &&
          canManageDo &&
          so.items.some((i) => i.reservedBaseQty > 0) ? (
            <Link
              href={`/outbound/delivery-orders/new?salesOrderId=${so.id}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90"
            >
              {messages.outbound.doNew}
            </Link>
          ) : null}

          {(so.status === "APPROVED" || so.status === "PARTIALLY_FULFILLED") &&
          hasUnreserved &&
          canReserve ? (
            <Button
              variant="outline"
              onClick={handleReserveMore}
              disabled={busy}
            >
              <Lock className="mr-1.5 h-4 w-4" />
              {messages.outbound.soReserveMoreButton}
            </Button>
          ) : null}

          {(so.status === "DRAFT" || so.status === "APPROVED") &&
          !hasAnyDispatched &&
          (canManage || canApprove) ? (
            <Button
              variant="destructive"
              onClick={handleCancel}
              disabled={busy}
            >
              <XCircle className="mr-1.5 h-4 w-4" />
              {messages.outbound.soCancelButton}
            </Button>
          ) : null}
        </div>
      </div>

      {so.status === "DRAFT" && canApprove ? (
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={allowPartial}
            onChange={(e) => setAllowPartial(e.target.checked)}
            className="h-4 w-4 rounded border-input"
          />
          {messages.outbound.soApprovePartialLabel}
        </label>
      ) : null}

      {(so.status === "APPROVED" || so.status === "PARTIALLY_FULFILLED") &&
      hasUnreserved ? (
        <Alert variant="default">{messages.outbound.soPartialNotice}</Alert>
      ) : null}

      {error ? <Alert variant="error">{error}</Alert> : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase text-muted-foreground">
              {messages.outbound.soColCustomer}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <div className="font-medium">{so.customer.name}</div>
            <div className="font-mono text-xs text-muted-foreground">
              {so.customer.code}
            </div>
            {so.customer.contactName ? (
              <div className="text-xs text-muted-foreground">
                {so.customer.contactName}
                {so.customer.phone ? ` · ${so.customer.phone}` : ""}
              </div>
            ) : null}
            {so.customerPoRef ? (
              <div className="text-xs text-muted-foreground">
                {messages.outbound.soPoRefLabel}:{" "}
                <span className="font-mono">{so.customerPoRef}</span>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase text-muted-foreground">
              {messages.outbound.soColExpectedDate}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <div className="font-medium">
              {so.expectedDate ? formatDateId(so.expectedDate) : "—"}
            </div>
            <div className="text-xs text-muted-foreground">
              {formatDateTimeId(so.createdAt)}
            </div>
            {so.notes ? (
              <div className="pt-1 text-xs text-muted-foreground">
                {so.notes}
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase text-muted-foreground">
              {messages.outbound.soAuditTitle}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-xs text-muted-foreground">
            <div>
              {messages.outbound.soCreatedBy}: {so.createdBy.fullName} (
              {so.createdBy.employeeCode})
            </div>
            {so.approvedBy ? (
              <div>
                {messages.outbound.soApprovedBy}: {so.approvedBy.fullName} (
                {so.approvedBy.employeeCode})
                {so.approvedAt ? ` · ${formatDateTimeId(so.approvedAt)}` : ""}
              </div>
            ) : null}
            {so.cancelledAt ? (
              <div>
                {messages.outbound.soCancelledAt}:{" "}
                {formatDateTimeId(so.cancelledAt)}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <CardHeader className="border-b border-border py-3.5">
          <CardTitle className="text-base">
            {messages.outbound.soItemsTitle}
          </CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.soFieldProduct}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.soColOrdered}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.soColReserved}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.soColDispatched}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.soColAvailable}
                </th>
                <th className="px-4 py-3 text-right font-medium">
                  {messages.outbound.soFieldUnitPrice}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {so.items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium">{item.product.name}</div>
                    <div className="font-mono text-xs text-muted-foreground">
                      {item.product.sku}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <div className="font-medium">
                      {formatNumberId(item.orderedQty)} {item.uomCode}
                    </div>
                    {item.uomCode !== item.product.baseUom ? (
                      <div className="text-muted-foreground">
                        ({formatNumberId(item.orderedBaseQty)}{" "}
                        {item.product.baseUom})
                      </div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {formatNumberId(item.reservedBaseQty)} {item.product.baseUom}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {formatNumberId(item.dispatchedBaseQty)}{" "}
                    {item.product.baseUom}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    <span
                      className={
                        item.unreservedBaseQty > 0 &&
                        item.liveAvailableBaseQty < item.unreservedBaseQty
                          ? "font-semibold text-destructive"
                          : "text-foreground"
                      }
                    >
                      {formatNumberId(item.liveAvailableBaseQty)}{" "}
                      {item.product.baseUom}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-xs">
                    {item.unitPrice !== null
                      ? formatCurrencyIdr(item.unitPrice)
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader className="border-b border-border py-3.5">
          <CardTitle className="text-base">
            {messages.outbound.soReservationsTitle}
          </CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.soResColLocation}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.soResColProduct}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.soResColQty}
                </th>
                <th className="px-4 py-3 font-medium">
                  {messages.outbound.soResColStatus}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {so.reservations.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-4 py-8 text-center text-sm text-muted-foreground"
                  >
                    {messages.outbound.soReservationsEmpty}
                  </td>
                </tr>
              ) : (
                so.reservations.map((res) => (
                  <tr key={res.id}>
                    <td className="px-4 py-3 font-mono text-xs font-medium">
                      {res.location.code}{" "}
                      <span className="font-sans font-normal text-muted-foreground">
                        {res.location.name}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className="font-mono font-medium">
                        {res.product.sku}
                      </span>{" "}
                      — {res.product.name}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {formatNumberId(res.qty)} {res.product.baseUom}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={resBadgeVariant(res.status)}>
                        {messages.outbound.resStatusLabels[res.status]}
                      </Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

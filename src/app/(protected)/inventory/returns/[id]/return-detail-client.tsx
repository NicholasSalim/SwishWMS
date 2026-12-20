"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, ClipboardCheck, XCircle } from "lucide-react";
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
import { formatNumberId } from "@/lib/format";
import {
  RETURN_DISPOSITION_VALUES,
  type ReturnDispositionValue,
  type ReturnStatusValue,
  type ReturnTypeValue,
} from "@/server/modules/inventory-control/inventory-control.schema";

interface ReturnDetailProps {
  returnOrder: {
    id: string;
    code: string;
    type: ReturnTypeValue;
    status: ReturnStatusValue;
    reason: string;
    notes: string | null;
    warehouse: { id: string; code: string; name: string };
    receivingLocation: { id: string; code: string; name: string };
    salesOrder: { id: string; code: string } | null;
    items: Array<{
      id: string;
      product: { id: string; sku: string; name: string; baseUom: string };
      returnedBaseQty: number;
      disposition: ReturnDispositionValue | null;
      targetLocation: { id: string; code: string; name: string } | null;
      inspectionNote: string | null;
    }>;
  };
  locations: Array<{ id: string; code: string; name: string; type: string }>;
  canManage: boolean;
  canComplete: boolean;
  canCancel: boolean;
  requiresManagerApproval: boolean;
}

export function ReturnDetailClient({
  returnOrder: ret,
  locations,
  canManage,
  canComplete,
  canCancel,
  requiresManagerApproval,
}: ReturnDetailProps) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const confirm = useConfirm();
  const toast = useToast();
  const { submitting: busy, run: runLock } = useSubmitLock();

  const [dispositions, setDispositions] = useState<
    Record<
      string,
      {
        disposition: ReturnDispositionValue;
        targetLocationId: string;
        inspectionNote: string;
      }
    >
  >({});

  const allowedDispositions: readonly ReturnDispositionValue[] =
    ret.type === "SUPPLIER_RETURN"
      ? (["SUPPLIER_RETURN", "DISPOSAL"] as const)
      : RETURN_DISPOSITION_VALUES;
  const defaultDisposition: ReturnDispositionValue =
    ret.type === "SUPPLIER_RETURN" ? "SUPPLIER_RETURN" : "QUARANTINE";

  useEffect(() => {
    const map: Record<
      string,
      {
        disposition: ReturnDispositionValue;
        targetLocationId: string;
        inspectionNote: string;
      }
    > = {};
    for (const it of ret.items) {
      map[it.id] = {
        disposition: it.disposition ?? defaultDisposition,
        targetLocationId:
          it.targetLocation?.id ??
          (ret.type === "SUPPLIER_RETURN" ? "" : ret.receivingLocation.id),
        inspectionNote: it.inspectionNote ?? "",
      };
    }
    setDispositions(map);
  }, [ret.items, ret.receivingLocation.id, ret.type, defaultDisposition]);

  async function postEndpoint(
    endpoint: string,
    body?: Record<string, unknown>,
  ) {
    await runLock(async () => {
      try {
        const res = await fetch(`/api/v1/returns/${ret.id}/${endpoint}`, {
          method: "POST",
          headers: {
            ...(body ? { "Content-Type": "application/json" } : {}),
            "Idempotency-Key": crypto.randomUUID(),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(
            data?.error?.message ?? messages.inventoryControl.retActionError,
          );
          return false;
        }
        if (endpoint === "inspect") {
          toast.success(messages.toasts.returnInspected);
        } else if (endpoint === "complete") {
          toast.success(messages.toasts.returnCompleted);
        } else if (endpoint === "cancel") {
          toast.success(messages.toasts.returnCancelled);
        }
        router.refresh();
        return true;
      } catch {
        toast.error(messages.common.networkError);
        return false;
      }
    });
  }

  function handleSaveInspection(e: React.FormEvent) {
    e.preventDefault();
    const items = ret.items.map((it) => {
      const cfg = dispositions[it.id];
      return {
        itemId: it.id,
        disposition: cfg?.disposition ?? defaultDisposition,
        targetLocationId: cfg?.targetLocationId || null,
        inspectionNote: cfg?.inspectionNote?.trim() || null,
      };
    });
    void postEndpoint("inspect", { items });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/inventory/returns"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {messages.inventoryControl.retBack}
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono text-2xl font-semibold tracking-tight">
              {ret.code}
            </h1>
            <Badge
              variant={
                ret.status === "COMPLETED"
                  ? "default"
                  : ret.status === "CANCELLED"
                    ? "destructive"
                    : "outline"
              }
            >
              {messages.inventoryControl.retStatusLabels[ret.status]}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {ret.warehouse.code} ·{" "}
            {messages.inventoryControl.retTypeLabels[ret.type]} · {ret.reason}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {ret.status === "INSPECTED" && canComplete ? (
            <Button
              onClick={async () => {
                const ok = await confirm({
                  title: messages.inventoryControl.retCompleteButton,
                  description: messages.inventoryControl.retCompleteConfirm.replace(
                    "{code}",
                    ret.code,
                  ),
                  confirmLabel: messages.inventoryControl.retCompleteButton,
                  cancelLabel: messages.common.cancel,
                });
                if (ok) void postEndpoint("complete");
              }}
              disabled={busy}
            >
              <CheckCircle2 className="mr-1.5 h-4 w-4" />
              {messages.inventoryControl.retCompleteButton}
            </Button>
          ) : null}

          {(ret.status === "REGISTERED" || ret.status === "INSPECTED") &&
          canCancel ? (
            <Button
              variant="destructive"
              onClick={async () => {
                const ok = await confirm({
                  title: messages.inventoryControl.retCancelButton,
                  description: messages.inventoryControl.retCancelConfirm.replace(
                    "{code}",
                    ret.code,
                  ),
                  confirmLabel: messages.inventoryControl.retCancelButton,
                  cancelLabel: messages.common.cancel,
                  destructive: true,
                });
                if (ok) void postEndpoint("cancel");
              }}
              disabled={busy}
            >
              <XCircle className="mr-1.5 h-4 w-4" />
              {messages.inventoryControl.retCancelButton}
            </Button>
          ) : null}
        </div>
      </div>

      {ret.status === "INSPECTED" && requiresManagerApproval ? (
        <Alert variant="default">
          {messages.inventoryControl.retManagerApprovalNotice}
        </Alert>
      ) : null}


      <Card>
        <CardHeader className="border-b border-border py-3.5">
          <CardTitle className="flex items-center gap-2 text-base">
            <ClipboardCheck className="h-4 w-4" />
            {messages.inventoryControl.retInspectTitle}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-5">
          <form onSubmit={handleSaveInspection} className="space-y-4">
            {ret.items.map((it) => {
              const cfg = dispositions[it.id] ?? {
                disposition: defaultDisposition,
                targetLocationId:
                  ret.type === "SUPPLIER_RETURN" ? "" : ret.receivingLocation.id,
                inspectionNote: "",
              };
              const editable =
                (ret.status === "REGISTERED" || ret.status === "INSPECTED") &&
                canManage;

              return (
                <div
                  key={it.id}
                  className="grid grid-cols-1 gap-3 rounded-lg border border-border p-3 md:grid-cols-12"
                >
                  <div className="md:col-span-4">
                    <div className="font-medium">{it.product.name}</div>
                    <div className="font-mono text-xs text-muted-foreground">
                      {it.product.sku} · {formatNumberId(it.returnedBaseQty)}{" "}
                      {it.product.baseUom}
                    </div>
                  </div>

                  <div className="space-y-1 md:col-span-3">
                    <Label className="text-xs">
                      {messages.inventoryControl.retFieldDisposition}
                    </Label>
                    {editable ? (
                      <select
                        value={cfg.disposition}
                        onChange={(e) =>
                          setDispositions((prev) => ({
                            ...prev,
                            [it.id]: {
                              ...cfg,
                              disposition: e.target
                                .value as ReturnDispositionValue,
                            },
                          }))
                        }
                        className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                      >
                        {allowedDispositions.map((d) => (
                          <option key={d} value={d}>
                            {messages.inventoryControl.retDispositionLabels[d]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="pt-1 text-xs">
                        {it.disposition
                          ? messages.inventoryControl.retDispositionLabels[
                              it.disposition
                            ]
                          : "—"}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1 md:col-span-3">
                    <Label className="text-xs">
                      {messages.inventoryControl.retFieldTargetLoc}
                    </Label>
                    {editable ? (
                      <select
                        value={cfg.targetLocationId}
                        onChange={(e) =>
                          setDispositions((prev) => ({
                            ...prev,
                            [it.id]: {
                              ...cfg,
                              targetLocationId: e.target.value,
                            },
                          }))
                        }
                        className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
                      >
                        {ret.type === "SUPPLIER_RETURN" ? (
                          <option value="">
                            {messages.inventoryControl.retAutoSourceLoc}
                          </option>
                        ) : null}
                        {locations.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.code} ({l.type})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="pt-1 font-mono text-xs">
                        {it.targetLocation?.code ?? "—"}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1 md:col-span-2">
                    <Label className="text-xs">
                      {messages.inventoryControl.retFieldNote}
                    </Label>
                    {editable ? (
                      <Input
                        value={cfg.inspectionNote}
                        onChange={(e) =>
                          setDispositions((prev) => ({
                            ...prev,
                            [it.id]: { ...cfg, inspectionNote: e.target.value },
                          }))
                        }
                      />
                    ) : (
                      <div className="pt-1 text-xs text-muted-foreground">
                        {it.inspectionNote ?? "—"}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {(ret.status === "REGISTERED" || ret.status === "INSPECTED") &&
            canManage ? (
              <Button type="submit" disabled={busy}>
                <ClipboardCheck className="mr-1.5 h-4 w-4" />
                {messages.inventoryControl.retSaveInspect}
              </Button>
            ) : null}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

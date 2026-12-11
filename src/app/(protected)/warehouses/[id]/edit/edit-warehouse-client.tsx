"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { Skeleton } from "@/components/ui/skeleton";
import { useSubmitLock } from "@/hooks/use-submit-lock";

interface WarehouseDetail {
  id: string;
  code: string;
  name: string;
  address: string | null;
  timezone: string;
}

export function EditWarehouseClient({ warehouseId }: { warehouseId: string }) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const toast = useToast();
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [timezone, setTimezone] = useState("Asia/Jakarta");
  const [loading, setLoading] = useState(true);
  const { submitting, run: runSubmit } = useSubmitLock();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/v1/warehouses/${warehouseId}`)
      .then(async (res) => {
        const json = (await res.json()) as {
          warehouse?: WarehouseDetail;
          error?: { message?: string };
        };
        if (!res.ok) {
          throw new Error(
            json.error?.message ?? messagesRef.current.warehouses.loadError,
          );
        }
        return json.warehouse;
      })
      .then((wh) => {
        if (!active || !wh) return;
        setCode(wh.code);
        setName(wh.name);
        setAddress(wh.address ?? "");
        setTimezone(wh.timezone);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : messagesRef.current.warehouses.loadError,
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [warehouseId]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runSubmit(
      async () => {
        setError(null);
        try {
          const res = await fetch(`/api/v1/warehouses/${warehouseId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name,
              address: address.trim() || null,
              timezone,
            }),
          });
          const json = (await res.json()) as { error?: { message?: string } };
          if (!res.ok) {
            setError(json.error?.message ?? messages.warehouses.updateError);
            return false;
          }
          toast.success(messages.toasts.warehouseUpdated);
          router.push("/warehouses");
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
      <div className="space-y-2">
        <Link
          href="/warehouses"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{messages.warehouses.backToWarehouses}</span>
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">
          {messages.warehouses.editWarehouse}
          {code ? ` — ${code}` : ""}
        </h1>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      <Card className="p-6 sm:p-8">
        {loading ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
            <div className="space-y-4">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="code">{messages.warehouses.fieldCode}</Label>
                  <Input id="code" value={code} disabled className="font-mono" />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="name">{messages.warehouses.fieldName}</Label>
                  <Input
                    id="name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="address">
                    {messages.warehouses.fieldAddress}
                  </Label>
                  <Input
                    id="address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="timezone">
                    {messages.warehouses.fieldTimezone}
                  </Label>
                  <select
                    id="timezone"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-input bg-input-bg px-3 text-sm text-foreground"
                  >
                    <option value="Asia/Jakarta">Asia/Jakarta (WIB)</option>
                    <option value="Asia/Makassar">Asia/Makassar (WITA)</option>
                    <option value="Asia/Jayapura">Asia/Jayapura (WIT)</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 border-t border-border pt-5">
              <Button type="submit" disabled={submitting}>
                {submitting
                  ? messages.common.saving
                  : messages.warehouses.submitEdit}
              </Button>
              <Link
                href="/warehouses"
                className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-accent"
              >
                {messages.common.cancel}
              </Link>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
}

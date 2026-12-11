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
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useSubmitLock } from "@/hooks/use-submit-lock";
import type { PartnerKind } from "@/server/modules/partners/partner.schema";

interface PartnerDetail {
  id: string;
  code: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
}

export function PartnerFormClient({
  kind,
  mode,
  partnerId,
}: {
  kind: PartnerKind;
  mode: "create" | "edit";
  partnerId?: string;
}) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const toast = useToast();
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const baseRoute = kind === "supplier" ? "/suppliers" : "/customers";
  const apiBase =
    kind === "supplier" ? "/api/v1/suppliers" : "/api/v1/customers";
  const detailKey = kind === "supplier" ? "supplier" : "customer";
  const copy = kind === "supplier" ? messages.suppliers : messages.customers;

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [contactName, setContactName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(mode === "edit");
  const [loadFailed, setLoadFailed] = useState(false);
  const { submitting, run: runSubmit } = useSubmitLock();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== "edit" || !partnerId) return;
    const controller = new AbortController();
    fetch(`${apiBase}/${partnerId}`, { signal: controller.signal })
      .then(async (res) => {
        const json = (await res.json()) as {
          supplier?: PartnerDetail;
          customer?: PartnerDetail;
          error?: { message?: string };
        };
        if (!res.ok) {
          const fallback =
            kind === "supplier"
              ? messagesRef.current.suppliers.loadError
              : messagesRef.current.customers.loadError;
          throw new Error(json.error?.message ?? fallback);
        }
        return json[detailKey];
      })
      .then((item) => {
        if (controller.signal.aborted || !item) return;
        setCode(item.code);
        setName(item.name);
        setContactName(item.contactName ?? "");
        setEmail(item.email ?? "");
        setPhone(item.phone ?? "");
        setAddress(item.address ?? "");
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const fallback =
          kind === "supplier"
            ? messagesRef.current.suppliers.loadError
            : messagesRef.current.customers.loadError;
        setLoadFailed(true);
        setError(err instanceof Error ? err.message : fallback);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [apiBase, detailKey, kind, mode, partnerId]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runSubmit(
      async (idempotencyKey) => {
        setError(null);
        try {
          const url = mode === "create" ? apiBase : `${apiBase}/${partnerId}`;
          const method = mode === "create" ? "POST" : "PATCH";
          const payload =
            mode === "create"
              ? {
                  code,
                  name,
                  contactName: contactName.trim() || undefined,
                  email: email.trim() || undefined,
                  phone: phone.trim() || undefined,
                  address: address.trim() || undefined,
                }
              : {
                  name,
                  contactName: contactName.trim() || null,
                  email: email.trim() || null,
                  phone: phone.trim() || null,
                  address: address.trim() || null,
                };

          const headers: Record<string, string> = {
            "Content-Type": "application/json",
          };
          if (mode === "create") {
            headers["Idempotency-Key"] = idempotencyKey;
          }

          const res = await fetch(url, {
            method,
            headers,
            body: JSON.stringify(payload),
          });
          const json = (await res.json()) as { error?: { message?: string } };
          if (!res.ok) {
            setError(
              json.error?.message ??
                (mode === "create" ? copy.createError : copy.updateError),
            );
            return false;
          }
          toast.success(
            mode === "create"
              ? messages.toasts.partnerCreated
              : messages.toasts.partnerUpdated,
          );
          router.push(baseRoute);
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
          href={baseRoute}
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{copy.backLabel}</span>
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">
          {mode === "create"
            ? copy.addLabel
            : `${copy.editLabel}${code ? ` — ${code}` : ""}`}
        </h1>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      {!loadFailed ? (
        <Card className="p-6 sm:p-8">
        {loading ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
            <div className="space-y-4">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="code">{messages.partners.fieldCode}</Label>
                  <Input
                    id="code"
                    placeholder={copy.codePlaceholder}
                    required
                    disabled={mode === "edit"}
                    className={mode === "edit" ? "font-mono" : undefined}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="name">{messages.partners.fieldName}</Label>
                  <Input
                    id="name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="contactName">
                    {messages.partners.fieldContactName}
                  </Label>
                  <Input
                    id="contactName"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="email">{messages.partners.fieldEmail}</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder={messages.auth.emailPlaceholder}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="phone">{messages.partners.fieldPhone}</Label>
                  <Input
                    id="phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="address">
                    {messages.partners.fieldAddress}
                  </Label>
                  <Input
                    id="address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 border-t border-border pt-5">
              <Button type="submit" disabled={submitting}>
                {submitting
                  ? messages.common.saving
                  : mode === "create"
                    ? copy.submitCreate
                    : copy.submitEdit}
              </Button>
              <Link
                href={baseRoute}
                className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-accent"
              >
                {messages.common.cancel}
              </Link>
            </div>
          </form>
        )}
      </Card>
      ) : null}
    </div>
  );
}

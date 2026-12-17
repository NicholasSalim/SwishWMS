"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSubmitLock } from "@/hooks/use-submit-lock";

export function NewCategoryClient() {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const toast = useToast();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const { submitting, run: runSubmit } = useSubmitLock();

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runSubmit(
      async (idempotencyKey) => {
        try {
          const res = await fetch("/api/v1/product-categories", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": idempotencyKey,
            },
            body: JSON.stringify({
              code,
              name,
              description: description.trim() || undefined,
            }),
          });
          const json = (await res.json()) as {
            message?: string;
            error?: { message?: string };
          };
          if (!res.ok) {
            toast.error(json.error?.message ?? messages.categories.createError);
            return false;
          }
          toast.success(json.message ?? messages.toasts.categoryCreated);
          router.push("/products/categories");
          router.refresh();
          return true;
        } catch {
          toast.error(messages.common.networkError);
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
          href="/products/categories"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{messages.categories.backToCategories}</span>
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">
          {messages.categories.addCategory}
        </h1>
      </div>


      <Card className="p-6 sm:p-8">
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="code">{messages.categories.fieldCode}</Label>
                <Input
                  id="code"
                  placeholder="ELEC"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="name">{messages.categories.fieldName}</Label>
                <Input
                  id="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="description">
                {messages.categories.fieldDescription}
              </Label>
              <Input
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 border-t border-border pt-5">
            <Button type="submit" disabled={submitting}>
              {submitting
                ? messages.common.saving
                : messages.categories.submitCreate}
            </Button>
            <Link
              href="/products/categories"
              className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-accent"
            >
              {messages.common.cancel}
            </Link>
          </div>
        </form>
      </Card>
    </div>
  );
}

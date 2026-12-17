"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useSubmitLock } from "@/hooks/use-submit-lock";

interface CategoryDetail {
  id: string;
  code: string;
  name: string;
  description: string | null;
}

export function EditCategoryClient({ categoryId }: { categoryId: string }) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const toast = useToast();
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const { submitting, run: runSubmit } = useSubmitLock();

  useEffect(() => {
    let active = true;
    fetch(`/api/v1/product-categories/${categoryId}`)
      .then(async (res) => {
        const json = (await res.json()) as {
          category?: CategoryDetail;
          error?: { message?: string };
        };
        if (!res.ok) {
          throw new Error(
            json.error?.message ?? messagesRef.current.categories.loadError,
          );
        }
        return json.category;
      })
      .then((cat) => {
        if (!active || !cat) return;
        setCode(cat.code);
        setName(cat.name);
        setDescription(cat.description ?? "");
      })
      .catch((err: unknown) => {
        if (!active) return;
        toast.error(
          err instanceof Error
            ? err.message
            : messagesRef.current.categories.loadError,
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [categoryId, toast]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runSubmit(
      async () => {
        try {
          const res = await fetch(`/api/v1/product-categories/${categoryId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name,
              description: description.trim() || null,
            }),
          });
          const json = (await res.json()) as {
            message?: string;
            error?: { message?: string };
          };
          if (!res.ok) {
            toast.error(json.error?.message ?? messages.categories.updateError);
            return false;
          }
          toast.success(json.message ?? messages.toasts.categoryUpdated);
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
          {messages.categories.editCategory}
          {code ? ` — ${code}` : ""}
        </h1>
      </div>


      <Card className="p-6 sm:p-8">
        {loading ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
            <Skeleton className="h-9 w-full" />
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="code">{messages.categories.fieldCode}</Label>
                  <Input id="code" value={code} disabled className="font-mono" />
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
                  : messages.categories.submitEdit}
              </Button>
              <Link
                href="/products/categories"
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

"use client";

import { useEffect, useState } from "react";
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
import { parseStrictNonNegativeNumber } from "@/lib/numeric-input";

interface CategoryOption {
  id: string;
  code: string;
  name: string;
}

export function NewProductClient() {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const toast = useToast();
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [metaLoading, setMetaLoading] = useState(true);

  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [baseUom, setBaseUom] = useState("PCS");
  const [minStock, setMinStock] = useState("0");
  const [description, setDescription] = useState("");
  const { submitting, run: runSubmit } = useSubmitLock();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/v1/product-categories?pageSize=100&isActive=true")
      .then((res) => res.json())
      .then((json: { categories?: CategoryOption[] }) => {
        if (active) setCategories(json.categories ?? []);
      })
      .catch(() => {
        // Handled cleanly as optional dropdown
      })
      .finally(() => {
        if (active) setMetaLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedMinStock = parseStrictNonNegativeNumber(minStock, {
      allowDecimal: false,
    });
    if (parsedMinStock === null) {
      setError(messages.products.createError);
      return;
    }
    await runSubmit(
      async (idempotencyKey) => {
        setError(null);
        try {
          const res = await fetch("/api/v1/products", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": idempotencyKey,
            },
            body: JSON.stringify({
              sku,
              name,
              categoryId: categoryId || null,
              baseUom,
              minStock: parsedMinStock,
              description: description.trim() || undefined,
            }),
          });
          const json = (await res.json()) as {
            product?: { id: string };
            error?: { message?: string };
          };
          if (!res.ok) {
            setError(json.error?.message ?? messages.products.createError);
            return false;
          }
          toast.success(messages.toasts.productCreated);
          router.push(
            json.product ? `/products/${json.product.id}` : "/products",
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
      <div className="space-y-2">
        <Link
          href="/products"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{messages.products.backToProducts}</span>
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">
          {messages.products.addProduct}
        </h1>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      <Card className="p-6 sm:p-8">
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="sku">{messages.products.fieldSku}</Label>
                <Input
                  id="sku"
                  placeholder="SKU-0001"
                  required
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="name">{messages.products.fieldName}</Label>
                <Input
                  id="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="categoryId">
                  {messages.products.fieldCategory}
                </Label>
                {metaLoading ? (
                  <Skeleton className="h-9 w-full" />
                ) : (
                  <select
                    id="categoryId"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-input bg-input-bg px-3 text-sm text-foreground"
                  >
                    <option value="">{messages.products.noCategory}</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.code} — {cat.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="baseUom">
                    {messages.products.fieldBaseUom}
                  </Label>
                  <Input
                    id="baseUom"
                    placeholder="PCS"
                    required
                    value={baseUom}
                    onChange={(e) => setBaseUom(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="minStock">
                    {messages.products.fieldMinStock}
                  </Label>
                  <Input
                    id="minStock"
                    type="number"
                    min={0}
                    step={1}
                    required
                    value={minStock}
                    onChange={(e) => setMinStock(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="description">
                  {messages.products.fieldDescription}
                </Label>
                <Input
                  id="description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 border-t border-border pt-5">
            <Button type="submit" disabled={submitting}>
              {submitting
                ? messages.common.saving
                : messages.products.submitCreate}
            </Button>
            <Link
              href="/products"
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

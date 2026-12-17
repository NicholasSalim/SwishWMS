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
import { parseStrictNonNegativeNumber } from "@/lib/numeric-input";

interface CategoryOption {
  id: string;
  code: string;
  name: string;
}

interface ProductDetail {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  categoryId: string | null;
  category: CategoryOption | null;
  baseUom: string;
  minStock: number;
}

export function EditProductClient({ productId }: { productId: string }) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const toast = useToast();
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [sku, setSku] = useState("");
  const [baseUom, setBaseUom] = useState("");
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [minStock, setMinStock] = useState("0");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const { submitting, run: runSubmit } = useSubmitLock();

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch(`/api/v1/products/${productId}`).then(async (res) => {
        const json = (await res.json()) as {
          product?: ProductDetail;
          error?: { message?: string };
        };
        if (!res.ok) {
          throw new Error(
            json.error?.message ?? messagesRef.current.products.loadError,
          );
        }
        return json.product;
      }),
      fetch("/api/v1/product-categories?pageSize=100&isActive=true").then(
        (res) => res.json() as Promise<{ categories?: CategoryOption[] }>,
      ),
    ])
      .then(([prod, meta]) => {
        if (!active) return;
        const cats = meta.categories ?? [];
        if (prod?.category && !cats.some((c) => c.id === prod.category?.id)) {
          setCategories([prod.category, ...cats]);
        } else {
          setCategories(cats);
        }
        if (prod) {
          setSku(prod.sku);
          setBaseUom(prod.baseUom);
          setName(prod.name);
          setCategoryId(prod.categoryId ?? "");
          setMinStock(String(prod.minStock));
          setDescription(prod.description ?? "");
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        toast.error(
          err instanceof Error
            ? err.message
            : messagesRef.current.products.loadError,
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [productId, toast]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsedMinStock = parseStrictNonNegativeNumber(minStock, {
      allowDecimal: false,
    });
    if (parsedMinStock === null) {
      toast.error(messages.products.updateError);
      return;
    }
    await runSubmit(
      async () => {
        try {
          const res = await fetch(`/api/v1/products/${productId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name,
              categoryId: categoryId || null,
              minStock: parsedMinStock,
              description: description.trim() || null,
            }),
          });
          const json = (await res.json()) as {
            message?: string;
            error?: { message?: string };
          };
          if (!res.ok) {
            toast.error(json.error?.message ?? messages.products.updateError);
            return false;
          }
          toast.success(json.message ?? messages.toasts.productUpdated);
          router.push("/products");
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
          href="/products"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{messages.products.backToProducts}</span>
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">
          {messages.products.editProduct}
          {sku ? ` — ${sku}` : ""}
        </h1>
      </div>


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
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="sku">{messages.products.fieldSku}</Label>
                  <Input id="sku" value={sku} disabled className="font-mono" />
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
                      value={baseUom}
                      disabled
                      className="font-mono"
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
                  : messages.products.submitEdit}
              </Button>
              <Link
                href="/products"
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

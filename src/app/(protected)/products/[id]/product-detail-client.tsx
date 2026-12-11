"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Printer, Sparkles, Trash2 } from "lucide-react";
import {
  BarcodeSvg,
  createCode128SvgElement,
} from "@/components/barcode/barcode-svg";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useKeyedSubmitLock, useSubmitLock } from "@/hooks/use-submit-lock";
import {
  BARCODE_TYPES,
  type BarcodeTypeValue,
} from "@/server/modules/products/product.schema";

interface UomConversion {
  id: string;
  uomCode: string;
  conversionFactor: number;
}

interface ProductBarcode {
  id: string;
  code: string;
  barcodeType: BarcodeTypeValue;
  uomCode: string | null;
  isPrimary: boolean;
}

interface ProductDetail {
  id: string;
  sku: string;
  name: string;
  description: string | null;
  baseUom: string;
  minStock: number;
  isActive: boolean;
  category: { id: string; code: string; name: string } | null;
  uomConversions: UomConversion[];
  barcodes: ProductBarcode[];
}

function formatTemplate(
  template: string,
  values: Record<string, string>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}

export function ProductDetailClient({
  productId,
  canManage,
}: {
  productId: string;
  canManage: boolean;
}) {
  const { messages } = useAppPreferences();
  const confirm = useConfirm();
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // UoM conversion form
  const [uomCode, setUomCode] = useState("");
  const [conversionFactor, setConversionFactor] = useState("");
  const { submitting: savingUom, run: runSaveUom } = useSubmitLock();
  const { busyKey: deletingId, runFor: runDelete } = useKeyedSubmitLock();

  // Barcode form
  const [barcodeCode, setBarcodeCode] = useState("");
  const [barcodeType, setBarcodeType] = useState<BarcodeTypeValue>("CODE128");
  const [barcodeUom, setBarcodeUom] = useState("");
  const [barcodePrimary, setBarcodePrimary] = useState(false);
  const { submitting: savingBarcode, run: runSaveBarcode } = useSubmitLock();
  const { submitting: generatingBarcode, run: runGenerateBarcode } =
    useSubmitLock();

  const loadProduct = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/v1/products/${productId}`, { signal });
        const json = (await res.json()) as {
          product?: ProductDetail;
          error?: { message?: string };
        };
        if (signal?.aborted) return;
        if (!res.ok || !json.product) {
          setError(
            json.error?.message ?? messagesRef.current.products.loadError,
          );
          return;
        }
        setProduct(json.product);
        setBarcodeUom(json.product.baseUom);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(messagesRef.current.common.networkError);
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [productId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadProduct(controller.signal);
    return () => controller.abort();
  }, [loadProduct]);

  async function handleAddUom(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runSaveUom(async (idempotencyKey) => {
      setError(null);
      setNotice(null);
      try {
        const res = await fetch(`/api/v1/products/${productId}/uoms`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({
            uomCode,
            conversionFactor: Number(conversionFactor),
          }),
        });
        const json = (await res.json()) as {
          message?: string;
          error?: { message?: string };
        };
        if (!res.ok) {
          setError(json.error?.message ?? messages.products.updateError);
          return false;
        }
        setUomCode("");
        setConversionFactor("");
        setNotice(json.message ?? "");
        await loadProduct();
        return true;
      } catch {
        setError(messages.common.networkError);
        return false;
      }
    });
  }

  async function handleDeleteUom(conv: UomConversion) {
    const ok = await confirm({
      description: formatTemplate(messages.products.uomConfirmRemove, {
        uom: conv.uomCode,
      }),
      destructive: true,
    });
    if (!ok) {
      return;
    }
    await runDelete(`uom:${conv.id}`, async () => {
      setError(null);
      setNotice(null);
      try {
        const res = await fetch(
          `/api/v1/products/${productId}/uoms/${conv.id}`,
          { method: "DELETE" },
        );
        const json = (await res.json()) as {
          message?: string;
          error?: { message?: string };
        };
        if (!res.ok) {
          setError(json.error?.message ?? messages.products.updateError);
          return;
        }
        setNotice(json.message ?? "");
        await loadProduct();
      } catch {
        setError(messages.common.networkError);
      }
    });
  }

  async function handleAddBarcode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runSaveBarcode(async (idempotencyKey) => {
      setError(null);
      setNotice(null);
      try {
        const res = await fetch(`/api/v1/products/${productId}/barcodes`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({
            code: barcodeCode,
            barcodeType,
            uomCode: barcodeUom || null,
            isPrimary: barcodePrimary,
          }),
        });
        const json = (await res.json()) as {
          message?: string;
          error?: { message?: string };
        };
        if (!res.ok) {
          setError(json.error?.message ?? messages.products.updateError);
          return false;
        }
        setBarcodeCode("");
        setBarcodePrimary(false);
        setNotice(json.message ?? "");
        await loadProduct();
        return true;
      } catch {
        setError(messages.common.networkError);
        return false;
      }
    });
  }

  async function handleGenerateInternalBarcode() {
    await runGenerateBarcode(async (idempotencyKey) => {
      setError(null);
      setNotice(null);
      try {
        const res = await fetch(
          `/api/v1/products/${productId}/barcodes/generate`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": idempotencyKey,
            },
            body: JSON.stringify({
              uomCode: barcodeUom || null,
              isPrimary: (product?.barcodes.length ?? 0) === 0,
            }),
          },
        );
        const json = (await res.json()) as {
          message?: string;
          error?: { message?: string };
        };
        if (!res.ok) {
          setError(json.error?.message ?? messages.products.updateError);
          return false;
        }
        setNotice(json.message ?? "");
        await loadProduct();
        return true;
      } catch {
        setError(messages.common.networkError);
        return false;
      }
    });
  }

  async function handleDeleteBarcode(bc: ProductBarcode) {
    const ok = await confirm({
      description: formatTemplate(messages.products.barcodeConfirmRemove, {
        code: bc.code,
      }),
      destructive: true,
    });
    if (!ok) {
      return;
    }
    await runDelete(`bc:${bc.id}`, async () => {
      setError(null);
      setNotice(null);
      try {
        const res = await fetch(
          `/api/v1/products/${productId}/barcodes/${bc.id}`,
          { method: "DELETE" },
        );
        const json = (await res.json()) as {
          message?: string;
          error?: { message?: string };
        };
        if (!res.ok) {
          setError(json.error?.message ?? messages.products.updateError);
          return;
        }
        setNotice(json.message ?? "");
        await loadProduct();
      } catch {
        setError(messages.common.networkError);
      }
    });
  }

  function handlePrintBarcodeLabel(bc: ProductBarcode) {
    if (!product) return;
    const printWin = window.open("", "_blank", "width=420,height=300");
    if (!printWin) return;

    const doc = printWin.document;
    doc.title = bc.code;

    const style = doc.createElement("style");
    style.textContent = [
      "body { font-family: ui-sans-serif, system-ui, sans-serif; margin: 16px; color: #000; }",
      ".label { border: 1px solid #000; padding: 12px; width: 320px; text-align: center; }",
      ".sku { font-family: monospace; font-size: 12px; margin-bottom: 4px; }",
      ".name { font-size: 14px; font-weight: 600; margin-bottom: 8px; }",
      ".code { font-family: monospace; font-size: 13px; margin-top: 6px; letter-spacing: 0.05em; }",
      "svg { max-width: 100%; height: 54px; }",
    ].join("\n");
    doc.head.appendChild(style);

    const container = doc.createElement("div");
    container.className = "label";

    const skuEl = doc.createElement("div");
    skuEl.className = "sku";
    skuEl.textContent = `${product.sku} · ${bc.uomCode ?? product.baseUom}`;
    container.appendChild(skuEl);

    const nameEl = doc.createElement("div");
    nameEl.className = "name";
    nameEl.textContent = product.name;
    container.appendChild(nameEl);

    container.appendChild(createCode128SvgElement(doc, bc.code, 54));

    const codeEl = doc.createElement("div");
    codeEl.className = "code";
    codeEl.textContent = bc.code;
    container.appendChild(codeEl);

    doc.body.appendChild(container);
    printWin.focus();
    printWin.print();
  }

  const uomOptions = product
    ? [product.baseUom, ...product.uomConversions.map((c) => c.uomCode)]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <Link
            href="/products"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{messages.products.backToProducts}</span>
          </Link>
          {loading ? (
            <Skeleton className="h-7 w-48 max-w-full sm:w-64" />
          ) : product ? (
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">
                {product.name}
              </h1>
              <Badge variant="outline" className="font-mono">
                {product.sku}
              </Badge>
              <Badge variant="secondary" className="font-mono">
                {product.baseUom}
              </Badge>
            </div>
          ) : null}
        </div>
        {canManage && product ? (
          <Link
            href={`/products/${product.id}/edit`}
            className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            {messages.products.actionEdit}
          </Link>
        ) : null}
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {notice ? <Alert variant="success">{notice}</Alert> : null}

      {loading ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="p-6">
            <Skeleton className="h-40 w-full" />
          </Card>
          <Card className="p-6">
            <Skeleton className="h-40 w-full" />
          </Card>
        </div>
      ) : product ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* UoM Conversions */}
          <Card className="h-fit">
            <CardHeader className="pb-4">
              <CardTitle className="text-base">
                {messages.products.uomSectionTitle}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              {product.uomConversions.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {messages.products.uomEmpty}
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {product.uomConversions.map((conv) => (
                    <li
                      key={conv.id}
                      className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0 text-sm"
                    >
                      <span className="font-mono">
                        1 <strong>{conv.uomCode}</strong> ={" "}
                        {conv.conversionFactor} {product.baseUom}
                      </span>
                      {canManage ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={deletingId === `uom:${conv.id}`}
                          aria-label={`${messages.products.uomRemove} ${conv.uomCode}`}
                          onClick={() => handleDeleteUom(conv)}
                          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}

              {canManage ? (
                <form
                  onSubmit={handleAddUom}
                  className="space-y-3 border-t border-border pt-4"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="uomCode">
                        {messages.products.uomCodeLabel}
                      </Label>
                      <Input
                        id="uomCode"
                        placeholder="BOX"
                        required
                        value={uomCode}
                        onChange={(e) => setUomCode(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="conversionFactor">
                        {messages.products.uomFactorLabel} ({product.baseUom})
                      </Label>
                      <Input
                        id="conversionFactor"
                        type="number"
                        step="any"
                        min="0.000001"
                        placeholder="12"
                        required
                        value={conversionFactor}
                        onChange={(e) => setConversionFactor(e.target.value)}
                      />
                    </div>
                  </div>
                  <Button type="submit" size="sm" disabled={savingUom}>
                    {savingUom
                      ? messages.common.saving
                      : messages.products.uomAddButton}
                  </Button>
                </form>
              ) : null}
            </CardContent>
          </Card>

          {/* Barcodes & Printable Labels */}
          <Card className="h-fit">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-4">
              <CardTitle className="text-base">
                {messages.products.barcodeSectionTitle}
              </CardTitle>
              {canManage ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={generatingBarcode}
                  onClick={handleGenerateInternalBarcode}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>
                    {generatingBarcode
                      ? messages.common.processing
                      : messages.products.barcodeGenerateButton}
                  </span>
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="space-y-5">
              {product.barcodes.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {messages.products.barcodeEmpty}
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {product.barcodes.map((bc) => (
                    <li
                      key={bc.id}
                      data-barcode-id={bc.id}
                      className="space-y-2.5 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-sm font-medium">
                            {bc.code}
                          </span>
                          <Badge variant="secondary">{bc.barcodeType}</Badge>
                          <Badge variant="outline" className="font-mono">
                            {bc.uomCode ?? product.baseUom}
                          </Badge>
                          {bc.isPrimary ? (
                            <Badge variant="default">
                              {messages.products.barcodePrimaryBadge}
                            </Badge>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handlePrintBarcodeLabel(bc)}
                          >
                            <Printer className="h-3.5 w-3.5" />
                            <span>{messages.products.barcodePrintLabel}</span>
                          </Button>
                          {canManage ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={deletingId === `bc:${bc.id}`}
                              aria-label={`${messages.products.uomRemove} ${bc.code}`}
                              onClick={() => handleDeleteBarcode(bc)}
                              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                      <BarcodeSvg value={bc.code} />
                    </li>
                  ))}
                </ul>
              )}

              {canManage ? (
                <form
                  onSubmit={handleAddBarcode}
                  className="space-y-3 border-t border-border pt-4"
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="barcodeCode">
                      {messages.products.barcodeCodeLabel}
                    </Label>
                    <Input
                      id="barcodeCode"
                      placeholder="8991234567890"
                      required
                      value={barcodeCode}
                      onChange={(e) => setBarcodeCode(e.target.value)}
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="barcodeType">
                        {messages.products.barcodeTypeLabel}
                      </Label>
                      <select
                        id="barcodeType"
                        value={barcodeType}
                        onChange={(e) =>
                          setBarcodeType(e.target.value as BarcodeTypeValue)
                        }
                        className="flex h-9 w-full rounded-md border border-input bg-input-bg px-3 text-sm text-foreground"
                      >
                        {BARCODE_TYPES.map((bt) => (
                          <option key={bt} value={bt}>
                            {bt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="barcodeUom">
                        {messages.products.barcodeUomLabel}
                      </Label>
                      <select
                        id="barcodeUom"
                        value={barcodeUom}
                        onChange={(e) => setBarcodeUom(e.target.value)}
                        className="flex h-9 w-full rounded-md border border-input bg-input-bg px-3 text-sm text-foreground"
                      >
                        {uomOptions.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={barcodePrimary}
                      onChange={(e) => setBarcodePrimary(e.target.checked)}
                      className="rounded border-input"
                    />
                    <span>{messages.products.barcodePrimaryLabel}</span>
                  </label>
                  <Button type="submit" size="sm" disabled={savingBarcode}>
                    {savingBarcode
                      ? messages.common.saving
                      : messages.products.barcodeAddButton}
                  </Button>
                </form>
              ) : null}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

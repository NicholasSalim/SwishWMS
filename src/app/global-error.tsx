"use client";

import { useEffect, useState } from "react";
import * as Sentry from "@sentry/nextjs";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [locale, setLocale] = useState<"id" | "en">("id");

  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  useEffect(() => {
    try {
      if (window.localStorage.getItem("swish_wms_locale") === "en") {
        setLocale("en");
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const isEn = locale === "en";

  return (
    <html lang={locale} className="dark">
      <body className="flex min-h-screen items-center justify-center bg-zinc-950 p-6 text-zinc-100">
        <div className="w-full max-w-md space-y-4 rounded-xl border border-zinc-800 bg-zinc-900 p-6 text-center">
          <h1 className="text-lg font-semibold">
            {isEn ? "SwishWMS — System Error" : "SwishWMS — Kesalahan Sistem"}
          </h1>
          <p className="text-sm text-zinc-400">
            {isEn
              ? "An unexpected error occurred. Please reload the application."
              : "Terjadi gangguan tak terduga. Silakan muat ulang aplikasi."}
          </p>
          {error.digest ? (
            <p className="font-mono text-xs text-zinc-500">
              Ref: {error.digest}
            </p>
          ) : null}
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center justify-center rounded-md bg-zinc-100 px-4 py-2 text-sm font-medium text-zinc-950 hover:bg-zinc-200"
          >
            {isEn ? "Reload" : "Muat Ulang"}
          </button>
        </div>
      </body>
    </html>
  );
}

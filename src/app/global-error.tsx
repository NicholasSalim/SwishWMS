"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="id" className="dark">
      <body className="flex min-h-screen items-center justify-center bg-zinc-950 p-6 text-zinc-100">
        <div className="w-full max-w-md space-y-4 rounded-xl border border-zinc-800 bg-zinc-900 p-6 text-center">
          <h1 className="text-lg font-semibold">
            SwishWMS — Kesalahan Sistem
          </h1>
          <p className="text-sm text-zinc-400">
            Terjadi gangguan tak terduga. Silakan muat ulang aplikasi.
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
            Muat Ulang
          </button>
        </div>
      </body>
    </html>
  );
}

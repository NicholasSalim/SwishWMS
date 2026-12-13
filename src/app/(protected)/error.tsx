"use client";

import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Button } from "@/components/ui/button";

export default function ProtectedError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { locale } = useAppPreferences();
  const isEn = locale === "en";

  useEffect(() => {
    console.error("[SwishWMS Error Boundary]", error.digest ?? error.message);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-md flex-col items-center justify-center gap-4 py-16 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <div className="space-y-1">
        <h1 className="text-lg font-semibold">
          {isEn ? "Something Went Wrong" : "Terjadi Kesalahan"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {isEn
            ? "Your request could not be processed right now. Please try reloading this page."
            : "Permintaan tidak dapat diproses saat ini. Silakan coba muat ulang halaman ini."}
        </p>
        {error.digest ? (
          <p className="font-mono text-xs text-muted-foreground">
            Ref: {error.digest}
          </p>
        ) : null}
      </div>
      <Button type="button" onClick={reset} size="sm">
        <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
        {isEn ? "Try Again" : "Coba Lagi"}
      </Button>
    </div>
  );
}

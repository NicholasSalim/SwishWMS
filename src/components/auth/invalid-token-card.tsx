"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Card, CardContent } from "@/components/ui/card";

export function InvalidTokenCard() {
  const { messages } = useAppPreferences();

  return (
    <Card>
      <CardContent className="space-y-5 p-6 text-center sm:p-8">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-destructive/40 bg-destructive/10 text-destructive">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-lg font-semibold tracking-tight">
            {messages.auth.invalidTokenTitle}
          </h1>
          <p className="text-sm text-muted-foreground">
            {messages.auth.invalidTokenDescription}
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex h-10 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          {messages.auth.backToHome}
        </Link>
      </CardContent>
    </Card>
  );
}

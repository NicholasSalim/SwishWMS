"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, FileQuestion, Home } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function NotFoundPage() {
  const router = useRouter();
  const { messages } = useAppPreferences();

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md">
        <Card>
          <CardContent className="space-y-5 p-6 text-center sm:p-8">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground">
              <FileQuestion className="h-6 w-6" />
            </div>

            <div className="space-y-1.5">
              <p className="font-mono text-xs font-semibold tracking-widest uppercase text-muted-foreground">
                404
              </p>
              <h1 className="text-lg font-semibold tracking-tight">
                {messages.common.notFoundTitle}
              </h1>
              <p className="text-sm text-muted-foreground">
                {messages.common.notFoundDescription}
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                className="w-full sm:flex-1"
                onClick={() => router.back()}
              >
                <ArrowLeft className="h-4 w-4" />
                {messages.common.notFoundGoBack}
              </Button>
              <Link
                href="/"
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 sm:flex-1"
              >
                <Home className="h-4 w-4" />
                {messages.common.notFoundBackHome}
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

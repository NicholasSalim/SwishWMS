"use client";

import { useState } from "react";
import Link from "next/link";
import { AuthFormBrand } from "@/components/auth/auth-form-brand";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSubmitLock } from "@/hooks/use-submit-lock";

export function ForgotPasswordClient() {
  const { messages } = useAppPreferences();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const { submitting: loading, run: runSubmit } = useSubmitLock();

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runSubmit(async () => {
      setError(null);
      setSuccess(null);
      try {
        const response = await fetch("/api/v1/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        });

        const payload = (await response.json()) as {
          message?: string;
          error?: { message?: string };
        };

        if (!response.ok) {
          setError(payload.error?.message ?? messages.auth.genericNetworkError);
          return false;
        }

        setSuccess(payload.message ?? "");
        setEmail("");
        return true;
      } catch {
        setError(messages.auth.genericNetworkError);
        return false;
      }
    });
  }

  return (
    <Card>
      <CardContent className="p-6 sm:p-8 md:p-10">
        <AuthFormBrand />
        <CardTitle className="mb-5">{messages.auth.forgotTitle}</CardTitle>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error ? <Alert variant="error">{error}</Alert> : null}
          {success ? <Alert variant="success">{success}</Alert> : null}

          <div className="space-y-1.5">
            <Label htmlFor="email">{messages.auth.emailLabel}</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              placeholder={messages.auth.emailPlaceholder}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? messages.auth.signingInButton : messages.auth.forgotSubmit}
          </Button>

          <div className="pt-1 text-center">
            <Link
              href="/login"
              className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              {messages.auth.backToLoginLink}
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

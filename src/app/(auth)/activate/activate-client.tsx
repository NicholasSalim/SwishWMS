"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthFormBrand } from "@/components/auth/auth-form-brand";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { useSubmitLock } from "@/hooks/use-submit-lock";

export function ActivateClient({ token }: { token: string }) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const { submitting: loading, run: runSubmit } = useSubmitLock();

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.search.includes("token=")) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (password !== confirmPassword) {
      setError(messages.auth.passwordMismatch);
      return;
    }

    await runSubmit(
      async () => {
        try {
          const response = await fetch("/api/v1/auth/activate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token, password }),
          });

          const payload = (await response.json()) as {
            message?: string;
            error?: { message?: string };
          };

          if (!response.ok) {
            setError(
              payload.error?.message ?? messages.auth.genericNetworkError,
            );
            return false;
          }

          setSuccess(payload.message ?? "");
          setPassword("");
          setConfirmPassword("");
          router.replace("/login?notice=activated");
          router.refresh();
          return true;
        } catch {
          setError(messages.auth.genericNetworkError);
          return false;
        }
      },
      { keepLockedOnSuccess: true },
    );
  }

  return (
    <Card>
      <CardContent className="p-6 sm:p-8 md:p-10">
        <AuthFormBrand />
        <CardTitle className="mb-5">{messages.auth.activateTitle}</CardTitle>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error ? <Alert variant="error">{error}</Alert> : null}
          {success ? <Alert variant="success">{success}</Alert> : null}

          <div className="space-y-1.5">
            <Label htmlFor="password">{messages.auth.newPasswordLabel}</Label>
            <PasswordInput
              id="password"
              name="password"
              autoComplete="new-password"
              required
              minLength={12}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="confirmPassword">
              {messages.auth.confirmPasswordLabel}
            </Label>
            <PasswordInput
              id="confirmPassword"
              name="confirmPassword"
              autoComplete="new-password"
              required
              minLength={12}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </div>

          <Button type="submit" className="w-full" disabled={loading}>
            {loading
              ? messages.auth.signingInButton
              : messages.auth.activateSubmit}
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

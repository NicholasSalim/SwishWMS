"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthFormBrand } from "@/components/auth/auth-form-brand";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { useSubmitLock } from "@/hooks/use-submit-lock";

export function LoginClient({
  notice,
}: {
  notice?: "activated" | "password_reset";
}) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { submitting: loading, run: runSubmit } = useSubmitLock();

  const noticeMessage =
    notice === "activated"
      ? messages.auth.activatedRedirectNotice
      : notice === "password_reset"
        ? messages.auth.passwordResetRedirectNotice
        : null;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runSubmit(
      async () => {
        setError(null);
        try {
          const response = await fetch("/api/v1/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password }),
          });

          const payload = (await response.json()) as {
            user?: { mustChangePassword?: boolean };
            error?: { message?: string };
          };

          if (!response.ok) {
            setError(
              payload.error?.message ?? messages.auth.genericNetworkError,
            );
            return false;
          }

          if (payload.user?.mustChangePassword) {
            router.push("/settings/account");
          } else {
            router.push("/dashboard");
          }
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

        <form onSubmit={handleSubmit} className="space-y-5">
          {noticeMessage && !error ? (
            <Alert variant="success">{noticeMessage}</Alert>
          ) : null}
          {error ? <Alert variant="error">{error}</Alert> : null}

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
              className="h-10"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">{messages.auth.passwordLabel}</Label>
              <Link
                href="/forgot-password"
                className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                {messages.auth.forgotPasswordLink}
              </Link>
            </div>
            <PasswordInput
              id="password"
              name="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-10"
            />
          </div>

          <Button type="submit" size="lg" className="w-full" disabled={loading}>
            {loading ? messages.auth.signingInButton : messages.auth.signInButton}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

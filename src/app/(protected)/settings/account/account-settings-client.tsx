"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useKeyedSubmitLock, useSubmitLock } from "@/hooks/use-submit-lock";
import { formatDateTimeId } from "@/lib/format";

interface SessionItem {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  lastActiveAt: string;
  expiresAt: string;
  createdAt: string;
  isCurrent: boolean;
}

interface AccountSettingsClientProps {
  employeeCode: string;
  fullName: string;
  email: string;
  roles: readonly string[];
  mustChangePassword?: boolean;
}

export function AccountSettingsClient({
  employeeCode,
  fullName,
  email,
  roles,
  mustChangePassword = false,
}: AccountSettingsClientProps) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const confirm = useConfirm();
  const toast = useToast();
  const [mustChange, setMustChange] = useState(mustChangePassword);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const { submitting: loading, run: runPasswordSubmit } = useSubmitLock();

  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(!mustChangePassword);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const { busyKey: revokingId, runFor: runRevoke } = useKeyedSubmitLock();

  const loadSessions = useCallback(
    async (signal?: AbortSignal) => {
      setSessionsLoading(true);
      setSessionError(null);
      try {
        const response = await fetch("/api/v1/auth/sessions", { signal });
        const payload = (await response.json()) as {
          sessions?: SessionItem[];
          error?: { message?: string };
        };
        if (signal?.aborted) return;
        if (!response.ok) {
          setSessionError(
            payload.error?.message ?? messages.common.networkError,
          );
          return;
        }
        setSessions(payload.sessions ?? []);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setSessionError(messages.common.networkError);
      } finally {
        if (!signal?.aborted) {
          setSessionsLoading(false);
        }
      }
    },
    [messages.common.networkError],
  );

  useEffect(() => {
    if (mustChangePassword) {
      setSessionsLoading(false);
      return;
    }
    const controller = new AbortController();
    void loadSessions(controller.signal);
    return () => controller.abort();
  }, [loadSessions, mustChangePassword]);

  async function handlePasswordSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (newPassword !== confirmPassword) {
      toast.error(messages.auth.passwordMismatch);
      return;
    }

    await runPasswordSubmit(async (idempotencyKey) => {
      try {
        const response = await fetch("/api/v1/auth/change-password", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKey,
          },
          body: JSON.stringify({ currentPassword, newPassword }),
        });

        const payload = (await response.json()) as {
          message?: string;
          error?: { message?: string };
        };

        if (!response.ok) {
          toast.error(payload.error?.message ?? messages.common.networkError);
          return false;
        }

        if (payload.message) {
          toast.success(payload.message);
        }
        setMustChange(false);
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        await loadSessions();
        router.refresh();
        return true;
      } catch {
        toast.error(messages.common.networkError);
        return false;
      }
    });
  }

  async function handleRevokeSession(sessionId: string) {
    const ok = await confirm({
      title: messages.account.revoke,
      description: messages.account.revokeConfirm,
      confirmLabel: messages.account.revoke,
      destructive: true,
    });
    if (!ok) return;

    await runRevoke(sessionId, async () => {
      try {
        const response = await fetch(`/api/v1/auth/sessions/${sessionId}`, {
          method: "DELETE",
        });
        const payload = (await response.json()) as {
          message?: string;
          error?: { message?: string };
        };
        if (!response.ok) {
          toast.error(
            payload.error?.message ?? messages.common.networkError,
          );
          return;
        }
        if (payload.message) {
          toast.success(payload.message);
        }
        await loadSessions();
      } catch {
        toast.error(messages.common.networkError);
      }
    });
  }

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold tracking-tight">
        {messages.nav.accountSettings}
      </h1>

      {mustChange ? (
        <Alert variant="error">
          {messages.account.mustChangePasswordAlert}
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-base">
                {messages.account.profileTitle}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-b border-border pb-2.5">
                <span className="text-muted-foreground">
                  {messages.account.employeeCode}
                </span>
                <span className="font-mono font-medium">{employeeCode}</span>
              </div>
              <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-b border-border pb-2.5">
                <span className="text-muted-foreground">
                  {messages.account.fullName}
                </span>
                <span className="font-medium break-words text-right">{fullName}</span>
              </div>
              <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-b border-border pb-2.5">
                <span className="text-muted-foreground">
                  {messages.account.email}
                </span>
                <span className="font-medium break-all text-right">{email}</span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <span className="text-muted-foreground">
                  {messages.account.roles}
                </span>
                <div className="flex flex-wrap justify-end gap-1">
                  {roles.map((r) => (
                    <Badge key={r} variant="secondary">
                      {r}
                    </Badge>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-base">
                {messages.auth.changePasswordTitle}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handlePasswordSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="currentPassword">
                    {messages.auth.currentPasswordLabel}
                  </Label>
                  <PasswordInput
                    id="currentPassword"
                    name="currentPassword"
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="newPassword">
                    {messages.auth.newPasswordLabel}
                  </Label>
                  <PasswordInput
                    id="newPassword"
                    name="newPassword"
                    autoComplete="new-password"
                    required
                    minLength={12}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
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
                    ? messages.common.processing
                    : messages.auth.changePasswordSubmit}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader className="pb-4">
            <CardTitle className="text-base">
              {messages.account.activeSessions}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {sessionError ? <Alert variant="error">{sessionError}</Alert> : null}
            {sessionsLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div
                    key={`sess-skeleton-${idx}`}
                    className="flex items-center justify-between gap-4 border-b border-border pb-3 last:border-b-0 last:pb-0"
                  >
                    <div className="space-y-1.5">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-3 w-48" />
                      <Skeleton className="h-3 w-28" />
                    </div>
                    <Skeleton className="h-8 w-16" />
                  </div>
                ))}
              </div>
            ) : sessions.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {messages.account.noSessions}
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {sessions.map((s) => (
                  <li
                    key={s.id}
                    className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-0.5 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-medium">
                          {s.ipAddress ?? messages.account.unknownIp}
                        </span>
                        {s.isCurrent ? (
                          <Badge variant="default">
                            {messages.account.currentSession}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="truncate text-muted-foreground">
                        {s.userAgent ?? messages.account.unknownDevice}
                      </p>
                      <p className="text-muted-foreground">
                        {formatDateTimeId(s.lastActiveAt)}
                      </p>
                    </div>
                    {!s.isCurrent ? (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={revokingId === s.id}
                        onClick={() => handleRevokeSession(s.id)}
                      >
                        {revokingId === s.id
                          ? messages.account.revoking
                          : messages.account.revoke}
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

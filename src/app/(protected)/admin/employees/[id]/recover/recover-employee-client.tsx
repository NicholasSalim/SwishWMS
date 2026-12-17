"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useSubmitLock } from "@/hooks/use-submit-lock";

interface EmployeeSummary {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
}

export function RecoverEmployeeClient({ employeeId }: { employeeId: string }) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const toast = useToast();
  const [employee, setEmployee] = useState<EmployeeSummary | null>(null);
  const [verificationNote, setVerificationNote] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const { submitting, run: runSubmit } = useSubmitLock();

  useEffect(() => {
    let active = true;
    fetch(`/api/v1/employees/${employeeId}`)
      .then(async (res) => {
        const json = (await res.json()) as {
          employee?: EmployeeSummary;
          error?: { message?: string };
        };
        if (!res.ok) {
          throw new Error(json.error?.message ?? messages.employees.loadError);
        }
        return json.employee ?? null;
      })
      .then((emp) => {
        if (active) setEmployee(emp);
      })
      .catch((err: unknown) => {
        if (active) {
          toast.error(
            err instanceof Error ? err.message : messages.employees.loadError,
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [employeeId, messages.employees.loadError, toast]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runSubmit(
      async (idempotencyKey) => {
        try {
          const res = await fetch(`/api/v1/employees/${employeeId}/recover`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": idempotencyKey,
            },
            body: JSON.stringify({
              verificationNote,
              ...(newEmail.trim() ? { newEmail: newEmail.trim() } : {}),
            }),
          });
          const json = (await res.json()) as {
            message?: string;
            error?: { message?: string };
          };
          if (!res.ok) {
            toast.error(json.error?.message ?? messages.employees.recoverError);
            return false;
          }
          toast.success(json.message ?? messages.toasts.employeeRecovered);
          router.push("/admin/employees");
          router.refresh();
          return true;
        } catch {
          toast.error(messages.common.networkError);
          return false;
        }
      },
      { keepLockedOnSuccess: true },
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link
          href="/admin/employees"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>{messages.employees.backToEmployees}</span>
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">
          {messages.employees.recoverEmployee}
          {employee ? ` — ${employee.fullName}` : ""}
        </h1>
      </div>


      <Card className="p-6 sm:p-8">
        {loading ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="verificationNote">
                  {messages.employees.fieldVerificationNote}
                </Label>
                <Input
                  id="verificationNote"
                  required
                  placeholder={messages.employees.verificationNotePlaceholder}
                  value={verificationNote}
                  onChange={(e) => setVerificationNote(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="newEmail">
                  {messages.employees.fieldNewEmailOptional}
                </Label>
                <Input
                  id="newEmail"
                  type="email"
                  placeholder={employee?.email ?? ""}
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                />
              </div>
            </div>

            <div className="flex items-center gap-2 border-t border-border pt-5">
              <Button type="submit" disabled={submitting}>
                {submitting
                  ? messages.common.processing
                  : messages.employees.submitRecover}
              </Button>
              <Link
                href="/admin/employees"
                className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-accent"
              >
                {messages.common.cancel}
              </Link>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
}

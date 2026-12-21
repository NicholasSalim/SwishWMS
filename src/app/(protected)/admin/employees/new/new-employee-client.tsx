"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { Skeleton } from "@/components/ui/skeleton";
import { useSubmitLock } from "@/hooks/use-submit-lock";

interface OptionItem {
  id: string;
  code: string;
  name: string;
}

export function NewEmployeeClient() {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const toast = useToast();
  const [roles, setRoles] = useState<OptionItem[]>([]);
  const [warehouses, setWarehouses] = useState<OptionItem[]>([]);
  const [metaLoading, setMetaLoading] = useState(true);

  const [employeeCode, setEmployeeCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [selectedWarehouseIds, setSelectedWarehouseIds] = useState<string[]>(
    [],
  );
  const { submitting, run: runSubmit } = useSubmitLock();
  const metaLoadErrorRef = useRef(messages.employees.metaLoadError);
  metaLoadErrorRef.current = messages.employees.metaLoadError;

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/v1/admin/meta", { signal: controller.signal })
      .then(async (res) => {
        const json = (await res.json()) as {
          roles?: OptionItem[];
          warehouses?: OptionItem[];
          error?: { message?: string };
        };
        if (!res.ok) {
          throw new Error(json.error?.message ?? metaLoadErrorRef.current);
        }
        return json;
      })
      .then((json) => {
        if (controller.signal.aborted) return;
        setRoles(json.roles ?? []);
        setWarehouses(json.warehouses ?? []);
      })
      .catch((err: unknown) => {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        toast.error(metaLoadErrorRef.current);
      })
      .finally(() => {
        if (!controller.signal.aborted) setMetaLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [toast]);

  function toggleSelection(list: string[], id: string): string[] {
    return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runSubmit(
      async (idempotencyKey) => {
        try {
          const res = await fetch("/api/v1/employees", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Idempotency-Key": idempotencyKey,
            },
            body: JSON.stringify({
              employeeCode,
              fullName,
              email,
              roleIds: selectedRoleIds,
              warehouseIds: selectedWarehouseIds,
            }),
          });
          const json = (await res.json()) as {
            error?: { message?: string };
          };
          if (!res.ok) {
            toast.error(json.error?.message ?? messages.employees.createError);
            return false;
          }
          toast.success(messages.toasts.employeeCreated);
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
          {messages.employees.addEmployee}
        </h1>
      </div>


      <Card className="p-6 sm:p-8">
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="employeeCode">
                  {messages.employees.fieldEmployeeCode}
                </Label>
                <Input
                  id="employeeCode"
                  placeholder="EMP-0002"
                  required
                  value={employeeCode}
                  onChange={(e) => setEmployeeCode(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="fullName">
                  {messages.employees.fieldFullName}
                </Label>
                <Input
                  id="fullName"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="empEmail">{messages.employees.fieldEmail}</Label>
                <Input
                  id="empEmail"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-5">
              <div className="space-y-2">
                <Label>{messages.employees.fieldRoles}</Label>
                {metaLoading ? (
                  <div className="flex flex-wrap gap-2">
                    <Skeleton className="h-8 w-28" />
                    <Skeleton className="h-8 w-32" />
                    <Skeleton className="h-8 w-24" />
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {roles.map((role) => {
                      const active = selectedRoleIds.includes(role.id);
                      return (
                        <Button
                          key={role.id}
                          type="button"
                          size="sm"
                          variant={active ? "default" : "outline"}
                          onClick={() =>
                            setSelectedRoleIds((prev) =>
                              toggleSelection(prev, role.id),
                            )
                          }
                        >
                          {role.code}
                        </Button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <Label>{messages.employees.fieldWarehouses}</Label>
                {metaLoading ? (
                  <div className="flex flex-wrap gap-2">
                    <Skeleton className="h-8 w-36" />
                    <Skeleton className="h-8 w-36" />
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {warehouses.map((wh) => {
                      const active = selectedWarehouseIds.includes(wh.id);
                      return (
                        <Button
                          key={wh.id}
                          type="button"
                          size="sm"
                          variant={active ? "default" : "outline"}
                          className="h-auto max-w-full whitespace-normal py-1.5 text-left"
                          onClick={() =>
                            setSelectedWarehouseIds((prev) =>
                              toggleSelection(prev, wh.id),
                            )
                          }
                        >
                          {wh.code} — {wh.name}
                        </Button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 border-t border-border pt-5">
            <Button type="submit" disabled={submitting || metaLoading}>
              {submitting
                ? messages.common.saving
                : messages.employees.submitCreate}
            </Button>
            <Link
              href="/admin/employees"
              className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-accent"
            >
              {messages.common.cancel}
            </Link>
          </div>
        </form>
      </Card>
    </div>
  );
}

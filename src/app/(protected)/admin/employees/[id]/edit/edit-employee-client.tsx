"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useSubmitLock } from "@/hooks/use-submit-lock";

interface OptionItem {
  id: string;
  code: string;
  name: string;
}

interface EmployeeDetail {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  roles: OptionItem[];
  warehouses: OptionItem[];
}

export function EditEmployeeClient({ employeeId }: { employeeId: string }) {
  const router = useRouter();
  const { messages } = useAppPreferences();
  const toast = useToast();
  const [roles, setRoles] = useState<OptionItem[]>([]);
  const [warehouses, setWarehouses] = useState<OptionItem[]>([]);
  const [employeeCode, setEmployeeCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);
  const [selectedWarehouseIds, setSelectedWarehouseIds] = useState<string[]>(
    [],
  );

  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const { submitting, run: runSubmit } = useSubmitLock();
  const loadErrorRef = useRef(messages.employees.loadError);
  loadErrorRef.current = messages.employees.loadError;

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch(`/api/v1/employees/${employeeId}`).then(async (res) => {
        const json = (await res.json()) as {
          employee?: EmployeeDetail;
          error?: { message?: string };
        };
        if (!res.ok) {
          throw new Error(json.error?.message ?? loadErrorRef.current);
        }
        return json.employee;
      }),
      fetch("/api/v1/admin/meta").then(async (res) => {
        const json = (await res.json()) as {
          roles?: OptionItem[];
          warehouses?: OptionItem[];
          error?: { message?: string };
        };
        if (!res.ok) {
          throw new Error(json.error?.message ?? loadErrorRef.current);
        }
        return json;
      }),
    ])
      .then(([emp, meta]) => {
        if (!active) return;
        setRoles(meta.roles ?? []);
        const activeWarehouses = meta.warehouses ?? [];
        const activeWhIds = new Set(activeWarehouses.map((w) => w.id));
        const mergedWarehouses = emp
          ? [
              ...activeWarehouses,
              ...emp.warehouses.filter((w) => !activeWhIds.has(w.id)),
            ]
          : activeWarehouses;
        setWarehouses(mergedWarehouses);
        if (emp) {
          setEmployeeCode(emp.employeeCode);
          setFullName(emp.fullName);
          setEmail(emp.email);
          setSelectedRoleIds(emp.roles.map((r) => r.id));
          setSelectedWarehouseIds(emp.warehouses.map((w) => w.id));
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadFailed(true);
        toast.error(
          err instanceof Error ? err.message : loadErrorRef.current,
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [employeeId, toast]);

  function toggleSelection(list: string[], id: string): string[] {
    return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runSubmit(
      async () => {
        try {
          const res = await fetch(`/api/v1/employees/${employeeId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              fullName,
              email,
              roleIds: selectedRoleIds,
              warehouseIds: selectedWarehouseIds,
            }),
          });
          const json = (await res.json()) as {
            message?: string;
            error?: { message?: string };
          };
          if (!res.ok) {
            toast.error(json.error?.message ?? messages.employees.updateError);
            return false;
          }
          toast.success(json.message ?? messages.toasts.employeeUpdated);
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
          {messages.employees.editEmployee}
          {employeeCode ? ` — ${employeeCode}` : ""}
        </h1>
      </div>


      <Card className="p-6 sm:p-8">
        {loading ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-4">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
            <div className="space-y-5">
              <div className="flex gap-2">
                <Skeleton className="h-8 w-28" />
                <Skeleton className="h-8 w-28" />
              </div>
              <div className="flex gap-2">
                <Skeleton className="h-8 w-36" />
                <Skeleton className="h-8 w-36" />
              </div>
            </div>
          </div>
        ) : loadFailed ? (
          <Alert variant="error">{messages.employees.loadError}</Alert>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="employeeCode">
                    {messages.employees.fieldEmployeeCode}
                  </Label>
                  <Input
                    id="employeeCode"
                    value={employeeCode}
                    disabled
                    className="font-mono"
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
                  <Label htmlFor="email">{messages.employees.fieldEmail}</Label>
                  <Input
                    id="email"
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
                </div>

                <div className="space-y-2">
                  <Label>{messages.employees.fieldWarehouses}</Label>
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
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 border-t border-border pt-5">
              <Button type="submit" disabled={submitting}>
                {submitting
                  ? messages.common.saving
                  : messages.employees.submitEdit}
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

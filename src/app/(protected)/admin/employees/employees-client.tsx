"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { useToast } from "@/components/ui/toast";
import { Badge } from "@/components/ui/badge";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useKeyedSubmitLock } from "@/hooks/use-submit-lock";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTimeId } from "@/lib/format";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { EmployeeActionsMenu } from "./employee-actions-menu";

interface RoleOption {
  id: string;
  code: string;
  name: string;
}

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface EmployeeRow {
  id: string;
  employeeCode: string;
  email: string;
  fullName: string;
  status: "PENDING_ACTIVATION" | "ACTIVE" | "DEACTIVATED";
  createdAt: string;
  roles: RoleOption[];
  warehouses: WarehouseOption[];
  activeSessionsCount: number;
}

interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

interface EmployeesClientProps {
  currentUserId: string;
  canCreate: boolean;
  canUpdate: boolean;
  canDeactivate: boolean;
  canRecover: boolean;
  canRevokeSessions: boolean;
}

const PAGE_SIZE = 25;

function formatTemplate(
  template: string,
  values: Record<string, string>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}

export function EmployeesClient({
  currentUserId,
  canCreate,
  canUpdate,
  canDeactivate,
  canRecover,
  canRevokeSessions,
}: EmployeesClientProps) {
  const { messages } = useAppPreferences();
  const toast = useToast();
  const confirm = useConfirm();
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const { busyKey: pendingActionId, runFor } = useKeyedSubmitLock();
  const [error, setError] = useState<string | null>(null);

  const statusLabels: Record<EmployeeRow["status"], string> = {
    ACTIVE: messages.employees.statusActive,
    PENDING_ACTIVATION: messages.employees.statusPending,
    DEACTIVATED: messages.employees.statusDeactivated,
  };

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, statusFilter]);

  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const requestSeqRef = useRef(0);

  const loadData = useCallback(
    async (targetPage: number, signal?: AbortSignal) => {
      const seq = ++requestSeqRef.current;
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          pageSize: String(PAGE_SIZE),
        });
        if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
        if (statusFilter) params.set("status", statusFilter);

        const empRes = await fetch(`/api/v1/employees?${params.toString()}`, {
          signal,
        });
        const empJson = (await empRes.json()) as {
          employees?: EmployeeRow[];
          pagination?: PaginationMeta;
          error?: { message?: string };
        };

        if (seq !== requestSeqRef.current) return;

        if (!empRes.ok) {
          setError(
            empJson.error?.message ?? messagesRef.current.employees.loadError,
          );
          return;
        }

        setEmployees(empJson.employees ?? []);
        if (empJson.pagination) {
          setPagination(empJson.pagination);
        }
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (seq !== requestSeqRef.current) return;
        setError(messagesRef.current.common.networkError);
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [debouncedSearch, statusFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadData(page, controller.signal);
    return () => controller.abort();
  }, [loadData, page]);

  async function handleDeactivate(emp: EmployeeRow) {
    const ok = await confirm({
      title: messages.employees.actionDeactivate,
      description: formatTemplate(messages.employees.confirmDeactivate, {
        name: emp.fullName,
        code: emp.employeeCode,
      }),
      confirmLabel: messages.employees.actionDeactivate,
      destructive: true,
    });
    if (!ok) {
      return;
    }
    await runFor(emp.id, async (idempotencyKey) => {
      try {
        const res = await fetch(`/api/v1/employees/${emp.id}/deactivate`, {
          method: "POST",
          headers: { "Idempotency-Key": idempotencyKey },
        });
        const json = (await res.json()) as {
          message?: string;
          error?: { message?: string };
        };
        if (!res.ok) {
          toast.error(json.error?.message ?? messages.employees.deactivateError);
          return;
        }
        toast.success(json.message ?? messages.employees.deactivateSuccess);
        await loadData(page);
      } catch {
        toast.error(messages.common.networkError);
      }
    });
  }

  async function handleReactivate(emp: EmployeeRow) {
    const ok = await confirm({
      title: messages.employees.actionReactivate,
      description: formatTemplate(messages.employees.confirmReactivate, {
        name: emp.fullName,
        code: emp.employeeCode,
        email: emp.email,
      }),
      confirmLabel: messages.employees.actionReactivate,
    });
    if (!ok) {
      return;
    }
    await runFor(emp.id, async (idempotencyKey) => {
      try {
        const res = await fetch(`/api/v1/employees/${emp.id}/reactivate`, {
          method: "POST",
          headers: { "Idempotency-Key": idempotencyKey },
        });
        const json = (await res.json()) as {
          message?: string;
          error?: { message?: string };
        };
        if (!res.ok) {
          toast.error(json.error?.message ?? messages.employees.reactivateError);
          return;
        }
        toast.success(json.message ?? messages.employees.reactivateSuccess);
        await loadData(page);
      } catch {
        toast.error(messages.common.networkError);
      }
    });
  }

  async function handleRevokeSessions(emp: EmployeeRow) {
    const ok = await confirm({
      title: messages.employees.actionRevokeSessions,
      description: formatTemplate(messages.employees.confirmRevokeSessions, {
        name: emp.fullName,
        code: emp.employeeCode,
      }),
      confirmLabel: messages.employees.actionRevokeSessions,
      destructive: true,
    });
    if (!ok) {
      return;
    }
    await runFor(emp.id, async (idempotencyKey) => {
      try {
        const res = await fetch(`/api/v1/employees/${emp.id}/revoke-sessions`, {
          method: "POST",
          headers: { "Idempotency-Key": idempotencyKey },
        });
        const json = (await res.json()) as {
          message?: string;
          error?: { message?: string };
        };
        if (!res.ok) {
          toast.error(json.error?.message ?? messages.employees.revokeError);
          return;
        }
        toast.success(json.message ?? messages.employees.revokeSuccess);
        await loadData(page);
      } catch {
        toast.error(messages.common.networkError);
      }
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-xl font-semibold tracking-tight">
          {messages.employees.title}
        </h1>
        {canCreate ? (
          <Link
            href="/admin/employees/new"
            className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            <span>{messages.employees.addEmployee}</span>
          </Link>
        ) : null}
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          placeholder={messages.employees.searchPlaceholder}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="sm:max-w-sm"
        />
        <select
          aria-label={messages.employees.filterStatusAria}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full max-w-full min-w-0 sm:w-auto h-9 rounded-md border border-input bg-input-bg px-3 text-sm text-foreground"
        >
          <option value="">{messages.employees.allStatuses}</option>
          <option value="ACTIVE">{messages.employees.statusActive}</option>
          <option value="PENDING_ACTIVATION">
            {messages.employees.statusPending}
          </option>
          <option value="DEACTIVATED">
            {messages.employees.statusDeactivated}
          </option>
        </select>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-5 py-3.5 font-medium">
                  {messages.employees.colEmployee}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.employees.colStatus}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.employees.colRolesWarehouses}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.employees.colSessions}
                </th>
                <th className="px-5 py-3.5 text-right font-medium">
                  <span className="sr-only">{messages.employees.colActions}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 6 }).map((_, index) => (
                  <tr key={`skeleton-${index}`}>
                    <td className="px-5 py-3.5">
                      <div className="space-y-1.5">
                        <Skeleton className="h-4 w-36" />
                        <Skeleton className="h-3 w-52" />
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <Skeleton className="h-5 w-16 rounded-full" />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex gap-1.5">
                        <Skeleton className="h-5 w-20 rounded-full" />
                        <Skeleton className="h-5 w-14 rounded-full" />
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <Skeleton className="h-4 w-6" />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex justify-end">
                        <Skeleton className="h-8 w-8 rounded-md" />
                      </div>
                    </td>
                  </tr>
                ))
              ) : employees.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-10 text-center text-muted-foreground"
                  >
                    {messages.employees.empty}
                  </td>
                </tr>
              ) : (
                employees.map((emp) => (
                  <tr
                    key={emp.id}
                    className="transition-colors hover:bg-accent/50"
                  >
                    <td className="px-5 py-3.5">
                      <p className="font-medium">{emp.fullName}</p>
                      <p className="font-mono text-xs text-muted-foreground">
                        {emp.employeeCode} · {emp.email}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {messages.employees.createdPrefix}:{" "}
                        {formatDateTimeId(emp.createdAt)}
                      </p>
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge
                        variant={
                          emp.status === "ACTIVE"
                            ? "default"
                            : emp.status === "DEACTIVATED"
                              ? "destructive"
                              : "secondary"
                        }
                      >
                        {statusLabels[emp.status]}
                      </Badge>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-wrap gap-1">
                        {emp.roles.map((r) => (
                          <Badge key={r.id} variant="secondary">
                            {r.code}
                          </Badge>
                        ))}
                        {emp.warehouses.map((w) => (
                          <Badge key={w.id} variant="outline">
                            {w.code}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs tabular-nums">
                      {emp.activeSessionsCount}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <EmployeeActionsMenu
                        employeeId={emp.id}
                        employeeName={emp.fullName}
                        status={emp.status}
                        activeSessionsCount={emp.activeSessionsCount}
                        isCurrentUser={emp.id === currentUserId}
                        canUpdate={canUpdate}
                        canRecover={canRecover}
                        canRevokeSessions={canRevokeSessions}
                        canDeactivate={canDeactivate}
                        disabled={pendingActionId === emp.id}
                        onRevokeSessions={() => handleRevokeSessions(emp)}
                        onReactivate={() => handleReactivate(emp)}
                        onDeactivate={() => handleDeactivate(emp)}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Pagination
        page={pagination.page}
        pageSize={pagination.pageSize}
        total={pagination.total}
        totalPages={pagination.totalPages}
        loading={loading}
        onPageChange={setPage}
      />
    </div>
  );
}

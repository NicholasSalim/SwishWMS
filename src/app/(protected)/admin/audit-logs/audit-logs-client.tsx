"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTimeId } from "@/lib/format";
import { useDebouncedValue } from "@/lib/use-debounced-value";

interface AuditLogRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  ipAddress: string | null;
  createdAt: string;
  actor: { employeeCode: string; fullName: string; email: string } | null;
  warehouse: { code: string; name: string } | null;
}

interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

const PAGE_SIZE = 25;

export function AuditLogsClient() {
  const { messages } = useAppPreferences();
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [page, setPage] = useState(1);
  const [actionFilter, setActionFilter] = useState("");
  const debouncedAction = useDebouncedValue(actionFilter, 300);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [debouncedAction]);

  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const requestSeqRef = useRef(0);

  const loadLogs = useCallback(
    async (targetPage: number, signal?: AbortSignal) => {
      const seq = ++requestSeqRef.current;
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          page: String(targetPage),
          pageSize: String(PAGE_SIZE),
        });
        if (debouncedAction.trim()) params.set("action", debouncedAction.trim());
        const res = await fetch(`/api/v1/audit-logs?${params.toString()}`, {
          signal,
        });
        const json = (await res.json()) as {
          logs?: AuditLogRow[];
          pagination?: PaginationMeta;
          error?: { message?: string };
        };
        if (seq !== requestSeqRef.current) return;
        if (!res.ok) {
          setError(json.error?.message ?? messagesRef.current.auditLogs.loadError);
          return;
        }
        setLogs(json.logs ?? []);
        if (json.pagination) {
          setPagination(json.pagination);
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
    [debouncedAction],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadLogs(page, controller.signal);
    return () => controller.abort();
  }, [loadLogs, page]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-xl font-semibold tracking-tight">
          {messages.auditLogs.title}
        </h1>
        <Input
          placeholder={messages.auditLogs.filterPlaceholder}
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="sm:w-72"
        />
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-5 py-3.5 font-medium">
                  {messages.auditLogs.colTime}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.auditLogs.colAction}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.auditLogs.colActor}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.auditLogs.colEntity}
                </th>
                <th className="px-5 py-3.5 font-medium">
                  {messages.auditLogs.colIp}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                Array.from({ length: 6 }).map((_, index) => (
                  <tr key={`audit-skeleton-${index}`}>
                    <td className="px-5 py-3.5">
                      <Skeleton className="h-4 w-32" />
                    </td>
                    <td className="px-5 py-3.5">
                      <Skeleton className="h-5 w-28 rounded-full" />
                    </td>
                    <td className="px-5 py-3.5">
                      <Skeleton className="h-4 w-36" />
                    </td>
                    <td className="px-5 py-3.5">
                      <Skeleton className="h-4 w-24" />
                    </td>
                    <td className="px-5 py-3.5">
                      <Skeleton className="h-4 w-20" />
                    </td>
                  </tr>
                ))
              ) : logs.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-10 text-center text-muted-foreground"
                  >
                    {messages.auditLogs.empty}
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr
                    key={log.id}
                    className="transition-colors hover:bg-accent/50"
                  >
                    <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs tabular-nums">
                      {formatDateTimeId(log.createdAt)}
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge variant="secondary">{log.action}</Badge>
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      {log.actor
                        ? `${log.actor.fullName} (${log.actor.employeeCode})`
                        : messages.auditLogs.systemActor}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-muted-foreground">
                      {log.entityType}
                      {log.entityId ? `:${log.entityId.slice(0, 8)}` : ""}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-muted-foreground">
                      {log.ipAddress ?? "—"}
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

"use client";

import { useState } from "react";
import { useAppPreferences } from "@/components/providers/app-preferences";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { usePaginatedList } from "@/hooks/use-paginated-list";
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

export function AuditLogsClient() {
  const { messages } = useAppPreferences();
  const [actionFilter, setActionFilter] = useState("");
  const debouncedAction = useDebouncedValue(actionFilter, 300);

  const { rows: logs, pagination, setPage, loading, error } =
    usePaginatedList<AuditLogRow>({
      endpoint: "/api/v1/audit-logs",
      dataKey: "logs",
      filters: { action: debouncedAction },
      fallbackError: messages.auditLogs.loadError,
      networkError: messages.common.networkError,
      autoRefresh: false,
    });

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

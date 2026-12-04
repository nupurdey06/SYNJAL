"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Button } from "@/components/ui/Button";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { DateText } from "@/components/ui/DateText";
import { Field } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { SearchInput } from "@/components/ui/SearchInput";
import { CopyReference, StaleIndicator } from "@/components/ui/states";
import { STALE_TIMES, usePagedQuery } from "@/hooks/useApi";
import { roleLabel } from "@/lib/permissions";
import type { AuditLog } from "@/types/domain";

const toIso = (d: string, end = false) => (d ? `${d}T${end ? "23:59:59" : "00:00:00"}+05:30` : undefined);

const correlationOf = (l: AuditLog): string | null => {
  if (l.correlation_id) return l.correlation_id;
  const det = l.details;
  if (det && typeof det.correlationId === "string") return det.correlationId;
  return null;
};

const columns: Column<AuditLog>[] = [
  { key: "t", header: "Time (IST)", cell: (l) => <DateText iso={l.timestamp} /> },
  { key: "a", header: "Actor", cell: (l) => `${l.actor_name} (${roleLabel(l.actor_role)})` },
  { key: "x", header: "Action", cell: (l) => <span className="font-medium">{l.action}</span> },
  { key: "e", header: "Target", cell: (l) => `${l.target_entity} · ${l.target_id}` },
  {
    key: "c",
    header: "Reference",
    cell: (l) => {
      const cid = correlationOf(l);
      return cid ? <CopyReference correlationId={cid} /> : "—";
    },
  },
  {
    key: "d",
    header: "Details",
    cell: (l) =>
      l.details ? (
        <details>
          <summary className="cursor-pointer text-brand">View</summary>
          <pre className="mt-1 max-w-sm overflow-x-auto whitespace-pre-wrap text-xs">{JSON.stringify(l.details, null, 2)}</pre>
        </details>
      ) : (
        "—"
      ),
  },
];

// Read-only by design: there are no edit or delete actions for audit records.
function AuditLogsContent() {
  const router = useRouter();
  const search = useSearchParams();

  const action = search.get("action") ?? "";
  const actorUserId = search.get("actorUserId") ?? "";
  const from = search.get("from") ?? "";
  const to = search.get("to") ?? "";
  const page = Math.max(1, Number(search.get("page") ?? "1") || 1);

  function updateQuery(patch: Record<string, string | undefined>) {
    const qs = new URLSearchParams(search.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (!v) qs.delete(k);
      else qs.set(k, v);
    }
    if (!("page" in patch)) qs.delete("page");
    const s = qs.toString();
    router.replace(s ? `/audit-logs?${s}` : "/audit-logs");
  }

  const q = usePagedQuery<AuditLog>(
    "/audit-logs",
    {
      action: action || undefined,
      actorUserId: actorUserId || undefined,
      from: toIso(from),
      to: toIso(to, true),
      page,
      limit: 25,
    },
    { staleTime: STALE_TIMES.list },
  );

  const hasFilters = Boolean(action || actorUserId || from || to);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Audit Logs"
        description="Append-only record of administrative and workflow activity."
        actions={<StaleIndicator isFetching={q.isFetching} dataUpdatedAt={q.dataUpdatedAt} />}
      />

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <SearchInput
            label="Filter by exact action"
            placeholder="Action, e.g. VIEWED_FARMER_PROFILE"
            value={action}
            maxLength={64}
            onChange={(v) => updateQuery({ action: v.trim() || undefined })}
          />
        </div>
        <div className="min-w-48">
          <SearchInput
            label="Filter by actor ID"
            placeholder="Actor user ID (optional)"
            value={actorUserId}
            maxLength={64}
            onChange={(v) => updateQuery({ actorUserId: v.trim() || undefined })}
          />
        </div>
        <Field label="From" type="date" value={from} onChange={(e) => updateQuery({ from: e.target.value || undefined })} />
        <Field label="To" type="date" value={to} onChange={(e) => updateQuery({ to: e.target.value || undefined })} />
        {hasFilters && (
          <Button variant="ghost" onClick={() => router.replace("/audit-logs")}>
            Clear
          </Button>
        )}
      </div>

      <DataTable
        columns={columns}
        rows={q.data?.rows}
        rowKey={(l) => l.id}
        loading={q.isLoading}
        errorObj={q.error}
        onRetry={() => q.refetch()}
        emptyTitle="No audit events"
        mobileCard={(l) => {
          const cid = correlationOf(l);
          return (
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-ink">{l.action}</span>
                <DateText iso={l.timestamp} className="text-xs text-muted" />
              </div>
              <p className="text-xs text-muted">
                {l.actor_name} ({roleLabel(l.actor_role)}) → {l.target_entity} · {l.target_id}
              </p>
              {cid && <CopyReference correlationId={cid} />}
              {l.details && (
                <details className="text-xs">
                  <summary className="cursor-pointer text-brand">View details</summary>
                  <pre className="mt-1 overflow-x-auto whitespace-pre-wrap">{JSON.stringify(l.details, null, 2)}</pre>
                </details>
              )}
            </div>
          );
        }}
      />
      {q.data && <Pagination meta={q.data.meta} onPageChange={(p) => updateQuery({ page: String(p) })} />}
    </div>
  );
}

export default function AuditLogsPage() {
  return (
    <Suspense fallback={null}>
      <AuditLogsContent />
    </Suspense>
  );
}

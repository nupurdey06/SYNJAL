"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { statusTone } from "@/components/requests/workflow";
import { Badge } from "@/components/ui/Badge";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { DateText } from "@/components/ui/DateText";
import { fmtSlaCountdown } from "@/components/ui/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { StaleIndicator } from "@/components/ui/states";
import { STALE_TIMES, usePagedQuery } from "@/hooks/useApi";
import { cn } from "@/lib/cn";
import type { EscalatedRequest } from "@/types/domain";

const columns: Column<EscalatedRequest>[] = [
  {
    key: "id",
    header: "Request",
    cell: (r) => (
      <Link className="font-mono text-xs text-brand underline" href={`/irrigation-requests/${encodeURIComponent(r.id)}`} onClick={(e) => e.stopPropagation()}>
        {r.id}
      </Link>
    ),
  },
  { key: "f", header: "Farmer", cell: (r) => r.farmer_name },
  {
    key: "l",
    header: "Level",
    cell: (r) => <Badge tone={r.escalation_level >= 2 ? "danger" : "warning"}>{`L${r.escalation_level}`}</Badge>,
  },
  {
    key: "to",
    header: "Escalated to",
    cell: (r) => (r.escalated_to_role ?? "—").replace(/[_+]/g, (c) => (c === "+" ? " + " : " ")),
  },
  { key: "s", header: "Status", cell: (r) => <Badge tone={statusTone(r.status)}>{r.status}</Badge> },
  {
    key: "sla",
    header: "SLA due",
    cell: (r) => {
      const l1 = fmtSlaCountdown(r.sla_l1_due_at);
      const l2 = fmtSlaCountdown(r.sla_l2_due_at);
      return (
        <div className="space-y-0.5 text-xs">
          {l1 && <p className={cn(l1.overdue ? "text-danger" : "text-muted")}>L1: {l1.text}</p>}
          {l2 && <p className={cn(l2.overdue ? "text-danger" : "text-muted")}>L2: {l2.text}</p>}
          {!l1 && !l2 && "—"}
        </div>
      );
    },
  },
  { key: "sub", header: "Submitted", cell: (r) => <DateText iso={r.submitted_at} /> },
  { key: "esc", header: "Escalated at", cell: (r) => <DateText iso={r.escalated_at} /> },
];

function EscalationsContent() {
  const router = useRouter();
  const search = useSearchParams();
  const page = Math.max(1, Number(search.get("page") ?? "1") || 1);
  const q = usePagedQuery<EscalatedRequest>("/escalations", { page, limit: 25 }, { staleTime: STALE_TIMES.list });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Escalations"
        description="Requests with no decision past the SLA: Level 1 (5 h) goes to the District Magistrate, Level 2 (48 h) also to the Super Admin."
        actions={<StaleIndicator isFetching={q.isFetching} dataUpdatedAt={q.dataUpdatedAt} />}
      />
      <DataTable
        columns={columns}
        rows={q.data?.rows}
        rowKey={(r) => r.id}
        loading={q.isLoading}
        errorObj={q.error}
        onRetry={() => q.refetch()}
        onRowClick={(r) => router.push(`/irrigation-requests/${encodeURIComponent(r.id)}`)}
        emptyTitle="No escalated requests"
        mobileCard={(r) => (
          <div className="space-y-1.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-brand">{r.id}</span>
              <Badge tone={r.escalation_level >= 2 ? "danger" : "warning"}>{`L${r.escalation_level}`}</Badge>
            </div>
            <p className="font-semibold text-ink">{r.farmer_name}</p>
            <p className="text-xs text-muted">
              To: {(r.escalated_to_role ?? "—").replace(/[_+]/g, (c) => (c === "+" ? " + " : " "))} · <Badge tone={statusTone(r.status)}>{r.status}</Badge>
            </p>
            <p className="text-xs text-muted">Escalated <DateText iso={r.escalated_at} /></p>
          </div>
        )}
      />
      {q.data && (
        <Pagination
          meta={q.data.meta}
          onPageChange={(p) => router.replace(p <= 1 ? "/escalations" : `/escalations?page=${p}`)}
        />
      )}
    </div>
  );
}

export default function EscalationsPage() {
  return (
    <Suspense fallback={null}>
      <EscalationsContent />
    </Suspense>
  );
}

"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { isTicket } from "@/components/requests/category";
import { slaStatusFor, stageLabel, stageOf, stageTone, statusTone } from "@/components/requests/workflow";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { DateText } from "@/components/ui/DateText";
import { Field } from "@/components/ui/Field";
import { fmtNum } from "@/components/ui/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { Select } from "@/components/ui/Select";
import { StaleIndicator } from "@/components/ui/states";
import { STALE_TIMES, usePagedQuery } from "@/hooks/useApi";
import { useSchemes } from "@/hooks/useSchemes";
import { cn } from "@/lib/cn";
import { can } from "@/lib/permissions";
import { useAuth } from "@/providers/AuthProvider";
import type { IrrigationRequest } from "@/types/domain";

const TABS = [
  { key: "all", label: "All" },
  { key: "water", label: "Water Requests" },
  { key: "electricity", label: "Tickets / Electricity" },
  { key: "new", label: "Unassigned" },
  { key: "escalated", label: "Escalated" },
] as const;

type TabKey = (typeof TABS)[number]["key"];
const toIso = (d: string, end = false) => (d ? `${d}T${end ? "23:59:59" : "00:00:00"}+05:30` : undefined);

function RequestsContent() {
  const router = useRouter();
  const search = useSearchParams();
  const { profile } = useAuth();
  const schemes = useSchemes();

  const category = search.get("category") ?? "";
  const stage = search.get("stage") ?? "";
  const status = search.get("status") ?? "";
  const schemeId = search.get("schemeId") ?? "";
  const escalated = search.get("escalated") === "true";
  const from = search.get("from") ?? "";
  const to = search.get("to") ?? "";
  const page = Math.max(1, Number(search.get("page") ?? "1") || 1);

  const activeTab: TabKey = escalated
    ? "escalated"
    : stage === "new"
      ? "new"
      : category === "water"
        ? "water"
        : category === "electricity"
          ? "electricity"
          : "all";

  function updateQuery(patch: Record<string, string | undefined>) {
    const qs = new URLSearchParams(search.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (!v) qs.delete(k);
      else qs.set(k, v);
    }
    if (!("page" in patch)) qs.delete("page");
    const s = qs.toString();
    router.replace(s ? `/irrigation-requests?${s}` : "/irrigation-requests");
  }

  function selectTab(key: TabKey) {
    if (key === "all") updateQuery({ category: undefined, stage: undefined, escalated: undefined });
    else if (key === "water") updateQuery({ category: "water", stage: undefined, escalated: undefined });
    else if (key === "electricity") updateQuery({ category: "electricity", stage: undefined, escalated: undefined });
    else if (key === "new") updateQuery({ category: undefined, stage: "new", escalated: undefined });
    else updateQuery({ category: undefined, stage: undefined, escalated: "true" });
  }

  const q = usePagedQuery<IrrigationRequest>(
    "/irrigation-requests",
    {
      category: category || undefined,
      stage: stage || undefined,
      status: status || undefined,
      schemeId: schemeId || undefined,
      escalated: escalated ? "true" : undefined,
      from: toIso(from),
      to: toIso(to, true),
      page,
      limit: 20,
    },
    { staleTime: STALE_TIMES.list },
  );

  const columns: Column<IrrigationRequest>[] = [
    { key: "id", header: "Request", cell: (r) => <span className="font-mono text-xs">{r.id}</span> },
    {
      key: "k",
      header: "Type",
      cell: (r) => <Badge tone={isTicket(r) ? "info" : "neutral"}>{isTicket(r) ? "Electricity ticket" : "Water"}</Badge>,
    },
    { key: "f", header: "Farmer", cell: (r) => r.farmer_name },
    // For tickets crop_name is the subject and crop_stage the issue type; 1 h / 0 L placeholders are never shown.
    { key: "c", header: "Crop / Subject", cell: (r) => <span className="font-medium">{r.crop_name}</span> },
    {
      key: "d",
      header: "Detail",
      cell: (r) => (isTicket(r) ? r.crop_stage : `${fmtNum(r.requested_hours)} h requested`),
      className: "text-muted",
    },
    { key: "u", header: "Urgency", cell: (r) => r.urgency },
    { key: "w", header: "Stage", cell: (r) => <Badge tone={stageTone(stageOf(r))}>{stageLabel(stageOf(r))}</Badge> },
    {
      key: "s",
      header: "Status / SLA",
      cell: (r) => {
        const sla = slaStatusFor(r);
        return (
          <div className="flex flex-wrap items-center gap-1">
            <Badge tone={statusTone(r.status)}>{r.status}</Badge>
            {(r.escalation_level ?? 0) > 0 && (
              <Badge tone={(r.escalation_level ?? 0) >= 2 ? "danger" : "warning"}>{`L${r.escalation_level}`}</Badge>
            )}
            {sla.l1 && (
              <span className={cn("text-xs", sla.l1.overdue ? "text-danger" : "text-muted")}>
                L1: {sla.l1.text}
              </span>
            )}
          </div>
        );
      },
    },
    { key: "t", header: "Submitted", cell: (r) => <DateText iso={r.submitted_at} /> },
    { key: "o", header: "Officer", cell: (r) => r.officer_name ?? "—" },
  ];

  const hasFilters = Boolean(category || stage || status || schemeId || escalated || from || to);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Requests & Tickets"
        description="Water requests and electricity tickets raised by farmers in your jurisdiction."
        actions={<StaleIndicator isFetching={q.isFetching} dataUpdatedAt={q.dataUpdatedAt} />}
      />

      <div role="tablist" aria-label="Request category" className="flex flex-wrap gap-1 border-b border-line">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={activeTab === t.key}
            onClick={() => selectTab(t.key)}
            className={cn(
              "-mb-px border-b-2 px-4 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand",
              activeTab === t.key ? "border-brand text-forest" : "border-transparent text-muted hover:text-ink",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5 text-sm font-medium text-ink">
          Stage
          <Select label="Filter by workflow stage" value={stage} onChange={(e) => updateQuery({ stage: e.target.value || undefined })}>
            <option value="">All stages</option>
            <option value="new">Submitted (new)</option>
            <option value="assigned_to_dm">With District Magistrate</option>
            <option value="dm_approved">Approved (awaiting sector)</option>
            <option value="sector_assigned">Sector assigned</option>
            <option value="work_done">Work done</option>
            <option value="resolved">Resolved</option>
            <option value="rejected">Rejected</option>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5 text-sm font-medium text-ink">
          Status
          <Select label="Filter by status" value={status} onChange={(e) => updateQuery({ status: e.target.value || undefined })}>
            <option value="">All statuses</option>
            <option value="submitted">submitted</option>
            <option value="under_review">under_review</option>
            <option value="approved">approved</option>
            <option value="rejected">rejected</option>
            <option value="scheduled">scheduled</option>
            <option value="fulfilled">fulfilled</option>
          </Select>
        </div>

        {can(profile, "schemes:read") && (
          <div className="flex flex-col gap-1.5 text-sm font-medium text-ink">
            Scheme
            <Select label="Filter by scheme" value={schemeId} onChange={(e) => updateQuery({ schemeId: e.target.value || undefined })}>
              <option value="">All schemes</option>
              {schemes.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </div>
        )}

        <Field label="From" type="date" value={from} onChange={(e) => updateQuery({ from: e.target.value || undefined })} />
        <Field label="To" type="date" value={to} onChange={(e) => updateQuery({ to: e.target.value || undefined })} />

        {hasFilters && (
          <Button
            variant="ghost"
            onClick={() => router.replace("/irrigation-requests")}
          >
            Clear filters
          </Button>
        )}
      </div>

      <DataTable
        columns={columns}
        rows={q.data?.rows}
        rowKey={(r) => r.id}
        loading={q.isLoading}
        errorObj={q.error}
        onRetry={() => q.refetch()}
        onRowClick={(r) => router.push(`/irrigation-requests/${encodeURIComponent(r.id)}`)}
        emptyTitle="Nothing here yet"
        emptyDescription="Requests and tickets matching your filters will appear here."
        mobileCard={(r) => {
          const sla = slaStatusFor(r);
          return (
            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-muted">{r.id}</span>
                <Badge tone={isTicket(r) ? "info" : "neutral"}>{isTicket(r) ? "Ticket" : "Water"}</Badge>
              </div>
              <p className="font-semibold text-ink">{r.crop_name}</p>
              <p className="text-xs text-muted">
                {r.farmer_name} · {isTicket(r) ? r.crop_stage : `${fmtNum(r.requested_hours)} h requested`}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={stageTone(stageOf(r))}>{stageLabel(stageOf(r))}</Badge>
                <Badge tone={statusTone(r.status)}>{r.status}</Badge>
                {(r.escalation_level ?? 0) > 0 && (
                  <Badge tone={(r.escalation_level ?? 0) >= 2 ? "danger" : "warning"}>{`L${r.escalation_level}`}</Badge>
                )}
              </div>
              {sla.l1 && (
                <p className={cn("text-xs", sla.l1.overdue ? "text-danger" : "text-muted")}>
                  SLA L1: {sla.l1.text}
                </p>
              )}
              <p className="text-xs text-muted">Submitted <DateText iso={r.submitted_at} /></p>
            </div>
          );
        }}
      />
      {q.data && <Pagination meta={q.data.meta} onPageChange={(p) => updateQuery({ page: String(p) })} />}
    </div>
  );
}

export default function RequestsPage() {
  return (
    <Suspense fallback={null}>
      <RequestsContent />
    </Suspense>
  );
}

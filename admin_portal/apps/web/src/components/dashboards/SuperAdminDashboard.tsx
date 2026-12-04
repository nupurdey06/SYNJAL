"use client";

import { ArrowUpDown } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { isTicket } from "@/components/requests/category";
import { Badge } from "@/components/ui/Badge";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { DateText } from "@/components/ui/DateText";
import { fmtNum } from "@/components/ui/format";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatCard } from "@/components/ui/StatCard";
import { ErrorState, StaleIndicator } from "@/components/ui/states";
import { STALE_TIMES, useItemQuery, usePagedQuery } from "@/hooks/useApi";
import { can, roleLabel } from "@/lib/permissions";
import { useAuth } from "@/providers/AuthProvider";
import type { AuditLog, DistrictRollup, DistrictsDashboard, EscalatedRequest, IrrigationRequest } from "@/types/domain";
import { ChartCard, KpiGrid, NotAvailableCard, RecentTable } from "./shared";

const DistrictBarChart = dynamic(() => import("./DistrictBarChart"), {
  ssr: false,
  loading: () => <Skeleton className="h-72 w-full" />,
});

type SortKey = "openRequests" | "escalatedL1" | "escalatedL2" | "requests" | "schemes" | "pumps" | "farmers" | "name";

const links = [
  ["/authorities", "User management"],
  ["/escalations", "Escalation monitoring"],
  ["/irrigation-requests?stage=new", "Pending assignments"],
  ["/audit-logs", "Audit log"],
  ["/reports", "Reports"],
] as const;

export function SuperAdminDashboard() {
  const router = useRouter();
  const { profile } = useAuth();
  const allowedSystem = can(profile, "dashboard:system");

  const q = useItemQuery<DistrictsDashboard>("/dashboard/districts", allowedSystem, STALE_TIMES.dashboard);
  const pendingQueue = usePagedQuery<IrrigationRequest>(
    "/irrigation-requests",
    { stage: "new", page: 1, limit: 5 },
    { enabled: can(profile, "requests:read"), staleTime: STALE_TIMES.list },
  );
  const escalations = usePagedQuery<EscalatedRequest>(
    "/escalations",
    { page: 1, limit: 5 },
    { enabled: can(profile, "escalations:read"), staleTime: STALE_TIMES.list },
  );
  const audits = usePagedQuery<AuditLog>(
    "/audit-logs",
    { page: 1, limit: 5 },
    { enabled: can(profile, "audit_logs:read"), staleTime: STALE_TIMES.list },
  );

  const [sortKey, setSortKey] = useState<SortKey>("openRequests");
  const [sortAsc, setSortAsc] = useState(false);

  const sortedDistricts = useMemo(() => {
    const list = [...(q.data?.districts ?? [])];
    list.sort((a, b) => {
      const cmp = sortKey === "name" ? a.name.localeCompare(b.name) : a[sortKey] - b[sortKey];
      return sortAsc ? cmp : -cmp;
    });
    return list;
  }, [q.data?.districts, sortKey, sortAsc]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortAsc((v) => !v);
    else {
      setSortKey(key);
      setSortAsc(key === "name");
    }
  }

  const sortHeader = (label: string, key: SortKey) => (
    <button
      type="button"
      onClick={() => toggleSort(key)}
      className="inline-flex items-center gap-1 font-medium uppercase hover:text-ink focus:outline-none focus-visible:underline"
    >
      {label}
      <ArrowUpDown size={12} aria-hidden className={sortKey === key ? "text-brand" : "opacity-50"} />
    </button>
  );

  const districtCols: Column<DistrictRollup>[] = [
    { key: "n", header: "District", cell: (d) => <span className="font-medium">{d.name}</span> },
    { key: "s", header: "Schemes", cell: (d) => fmtNum(d.schemes), className: "text-right" },
    { key: "p", header: "Pumps", cell: (d) => fmtNum(d.pumps), className: "text-right" },
    { key: "f", header: "Farmers", cell: (d) => fmtNum(d.farmers), className: "text-right" },
    { key: "r", header: "Requests", cell: (d) => fmtNum(d.requests), className: "text-right" },
    { key: "o", header: "Open", cell: (d) => fmtNum(d.openRequests), className: "text-right" },
    { key: "e1", header: "L1", cell: (d) => fmtNum(d.escalatedL1), className: "text-right" },
    { key: "e2", header: "L2", cell: (d) => fmtNum(d.escalatedL2), className: "text-right" },
  ];

  const queueCols: Column<IrrigationRequest>[] = [
    { key: "id", header: "Request", cell: (r) => <span className="font-mono text-xs">{r.id}</span> },
    { key: "k", header: "Type", cell: (r) => <Badge tone={isTicket(r) ? "info" : "neutral"}>{isTicket(r) ? "Ticket" : "Water"}</Badge> },
    { key: "f", header: "Farmer", cell: (r) => r.farmer_name },
    { key: "c", header: "Crop / Subject", cell: (r) => r.crop_name },
    { key: "t", header: "Submitted", cell: (r) => <DateText iso={r.submitted_at} /> },
  ];

  const escalationCols: Column<EscalatedRequest>[] = [
    { key: "id", header: "Request", cell: (r) => <span className="font-mono text-xs">{r.id}</span> },
    { key: "f", header: "Farmer", cell: (r) => r.farmer_name },
    { key: "l", header: "Level", cell: (r) => <Badge tone={r.escalation_level >= 2 ? "danger" : "warning"}>{`L${r.escalation_level}`}</Badge> },
    { key: "e", header: "Escalated", cell: (r) => <DateText iso={r.escalated_at} /> },
  ];

  const auditCols: Column<AuditLog>[] = [
    { key: "t", header: "Time", cell: (l) => <DateText iso={l.timestamp} /> },
    { key: "a", header: "Actor", cell: (l) => `${l.actor_name} (${roleLabel(l.actor_role)})` },
    { key: "x", header: "Action", cell: (l) => <span className="font-medium">{l.action}</span> },
    { key: "e", header: "Target", cell: (l) => `${l.target_entity} · ${l.target_id}` },
  ];

  if (!allowedSystem) {
    return <NotAvailableCard title="System overview unavailable" reason="Your account does not hold the dashboard:system permission." />;
  }

  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;

  const t = q.data?.totals;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">State-wide operational counts from stored records across all Odisha districts.</p>
        <StaleIndicator isFetching={q.isFetching} dataUpdatedAt={q.dataUpdatedAt} />
      </div>

      <KpiGrid label="State summary" columns={4}>
        <StatCard label="Districts" value={fmtNum(t?.districts)} loading={q.isLoading} />
        <StatCard label="Schemes" value={fmtNum(t?.schemes)} loading={q.isLoading} />
        <StatCard label="Farmers" value={fmtNum(t?.farmers)} loading={q.isLoading} />
        <StatCard label="Pumps" value={fmtNum(t?.pumps)} loading={q.isLoading} />
        <StatCard label="Requests & tickets" value={fmtNum(t?.requests)} loading={q.isLoading} />
        <StatCard label="Open" value={fmtNum(t?.openRequests)} hint="Submitted or under review" loading={q.isLoading} />
        <StatCard label="Escalated L1" value={fmtNum(t?.escalatedL1)} hint="Past 5 h SLA" loading={q.isLoading} />
        <StatCard label="Escalated L2" value={fmtNum(t?.escalatedL2)} hint="Past 48 h SLA" loading={q.isLoading} />
      </KpiGrid>

      <ChartCard
        title="District-wise open and escalated requests"
        description="Counts of submitted/under-review requests and current L1/L2 escalations by district."
        loading={q.isLoading}
        error={q.error}
        onRetry={() => q.refetch()}
        empty={!q.data || q.data.districts.length === 0}
        emptyTitle="No district metrics available"
      >
        {q.data && <DistrictBarChart rows={q.data.districts} />}
      </ChartCard>

      <section aria-label="District breakdown" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-ink">District performance table</h2>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
            <span>Sort by:</span>
            {sortHeader("Open", "openRequests")}
            {sortHeader("L1", "escalatedL1")}
            {sortHeader("L2", "escalatedL2")}
            {sortHeader("Requests", "requests")}
            {sortHeader("Name", "name")}
          </div>
        </div>
        <DataTable
          columns={districtCols}
          rows={sortedDistricts}
          rowKey={(d) => d.districtId}
          loading={q.isLoading}
          emptyTitle="No districts"
          mobileCard={(d) => (
            <div className="space-y-1 text-sm">
              <p className="font-semibold text-ink">{d.name}</p>
              <p className="text-xs text-muted">
                Schemes {fmtNum(d.schemes)} · Pumps {fmtNum(d.pumps)} · Farmers {fmtNum(d.farmers)}
              </p>
              <p className="text-xs text-muted">
                Open {fmtNum(d.openRequests)} · L1 {fmtNum(d.escalatedL1)} · L2 {fmtNum(d.escalatedL2)}
              </p>
            </div>
          )}
        />
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <RecentTable
          title="Pending DM assignment queue"
          description="Submitted requests waiting to be assigned to a District Magistrate."
          viewAllHref="/irrigation-requests?stage=new"
          columns={queueCols}
          rows={pendingQueue.data?.rows}
          rowKey={(r) => r.id}
          loading={pendingQueue.isLoading}
          error={pendingQueue.error}
          onRetry={() => pendingQueue.refetch()}
          onRowClick={(r) => router.push(`/irrigation-requests/${encodeURIComponent(r.id)}`)}
          emptyTitle="No unassigned requests"
          emptyDescription="All submitted requests and tickets have been assigned."
        />

        <RecentTable
          title="Recent escalations"
          description="Open requests that crossed L1 (5 h) or L2 (48 h) SLA thresholds."
          viewAllHref="/escalations"
          columns={escalationCols}
          rows={escalations.data?.rows}
          rowKey={(r) => r.id}
          loading={escalations.isLoading}
          error={escalations.error}
          onRetry={() => escalations.refetch()}
          onRowClick={(r) => router.push(`/irrigation-requests/${encodeURIComponent(r.id)}`)}
          emptyTitle="No active escalations"
        />
      </div>

      <RecentTable
        title="Recent audit events"
        description="Latest append-only authority portal events."
        viewAllHref="/audit-logs"
        columns={auditCols}
        rows={audits.data?.rows}
        rowKey={(l) => l.id}
        loading={audits.isLoading}
        error={audits.error}
        onRetry={() => audits.refetch()}
        emptyTitle="No audit events yet"
      />

      <section aria-label="Quick navigation" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {links.map(([href, label]) => (
          <Link key={href} href={href} className="rounded-xl border border-line bg-white p-4 text-sm font-medium text-forest transition hover:bg-mint">
            {label} →
          </Link>
        ))}
      </section>

      <section aria-label="Not yet available" className="grid gap-3 md:grid-cols-2">
        <NotAvailableCard
          title="Water and energy consumption overview"
          reason="Needs a state-wide aggregate of stored audits; see Reports for the per-scheme figures that exist."
        />
        <NotAvailableCard
          title="Permission management"
          reason="Permissions are fixed per role in code for now; per-user overrides need an approved database change."
        />
      </section>
    </div>
  );
}

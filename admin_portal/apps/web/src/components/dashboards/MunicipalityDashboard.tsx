"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { isTicket } from "@/components/requests/category";
import { stageLabel, stageOf } from "@/components/requests/workflow";
import { Badge } from "@/components/ui/Badge";
import { type Column } from "@/components/ui/DataTable";
import { DateText } from "@/components/ui/DateText";
import { fmtNum } from "@/components/ui/format";
import { StatCard } from "@/components/ui/StatCard";
import { ErrorState, StaleIndicator } from "@/components/ui/states";
import { STALE_TIMES, useItemQuery, usePagedQuery } from "@/hooks/useApi";
import { can } from "@/lib/permissions";
import { useAuth } from "@/providers/AuthProvider";
import type { AuditLog, DashboardSummary, IrrigationRequest, ReportSummary } from "@/types/domain";
import { KpiGrid, NotAvailableCard, RecentTable } from "./shared";

export function MunicipalityDashboard() {
  const router = useRouter();
  const { profile } = useAuth();

  const summary = useItemQuery<DashboardSummary>("/dashboard/summary", can(profile, "dashboard:read"), STALE_TIMES.dashboard);
  const requests = usePagedQuery<IrrigationRequest>(
    "/irrigation-requests",
    { page: 1, limit: 5 },
    { enabled: can(profile, "requests:read"), staleTime: STALE_TIMES.list },
  );
  const reports = useItemQuery<ReportSummary>("/reports/summary", can(profile, "reports:read"), STALE_TIMES.dashboard);
  const audits = usePagedQuery<AuditLog>(
    "/audit-logs",
    { page: 1, limit: 5 },
    { enabled: can(profile, "audit_logs:read"), staleTime: STALE_TIMES.list },
  );

  const reqCols: Column<IrrigationRequest>[] = [
    { key: "id", header: "Request", cell: (r) => <span className="font-mono text-xs">{r.id}</span> },
    { key: "k", header: "Type", cell: (r) => <Badge tone={isTicket(r) ? "info" : "neutral"}>{isTicket(r) ? "Ticket" : "Water"}</Badge> },
    { key: "f", header: "Farmer", cell: (r) => r.farmer_name },
    { key: "c", header: "Crop / Subject", cell: (r) => r.crop_name },
    { key: "w", header: "Stage", cell: (r) => stageLabel(stageOf(r)) },
    { key: "t", header: "Submitted", cell: (r) => <DateText iso={r.submitted_at} /> },
  ];

  const auditCols: Column<AuditLog>[] = [
    { key: "t", header: "Time", cell: (l) => <DateText iso={l.timestamp} /> },
    { key: "x", header: "Action", cell: (l) => <span className="font-medium">{l.action}</span> },
    { key: "e", header: "Target", cell: (l) => `${l.target_entity} · ${l.target_id}` },
  ];

  const s = summary.data;
  const rep = reports.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">Assigned requests, district report totals, and your personal audit trail.</p>
        <StaleIndicator isFetching={summary.isFetching} dataUpdatedAt={summary.dataUpdatedAt} />
      </div>

      {summary.error ? (
        <ErrorState error={summary.error} onRetry={() => summary.refetch()} />
      ) : (
        <KpiGrid label="District summary" columns={5}>
          <StatCard label="Farmers" value={fmtNum(s?.farmers)} loading={summary.isLoading} />
          <StatCard label="Schemes" value={fmtNum(s?.schemes)} loading={summary.isLoading} />
          <StatCard label="Requests in scope" value={fmtNum(requests.data?.meta.total)} loading={requests.isLoading} />
          <StatCard
            label="Approval rate"
            value={rep?.requests.approvalRate == null ? "—" : fmtNum(rep.requests.approvalRate * 100)}
            unit={rep?.requests.approvalRate == null ? undefined : "%"}
            loading={reports.isLoading}
          />
          <StatCard
            label="Avg hours to decision"
            value={fmtNum(rep?.requests.avgHoursToDecision)}
            unit={rep?.requests.avgHoursToDecision == null ? undefined : "h"}
            loading={reports.isLoading}
          />
        </KpiGrid>
      )}

      <RecentTable
        title="Assigned requests & tickets"
        viewAllHref="/irrigation-requests"
        columns={reqCols}
        rows={requests.data?.rows}
        rowKey={(r) => r.id}
        loading={requests.isLoading}
        error={requests.error}
        onRetry={() => requests.refetch()}
        onRowClick={(r) => router.push(`/irrigation-requests/${encodeURIComponent(r.id)}`)}
        emptyTitle="No requests assigned to you"
      />

      <RecentTable
        title="Own audit trail"
        viewAllHref="/audit-logs"
        columns={auditCols}
        rows={audits.data?.rows}
        rowKey={(l) => l.id}
        loading={audits.isLoading}
        error={audits.error}
        onRetry={() => audits.refetch()}
        emptyTitle="No audit events recorded"
      />

      <div className="flex flex-wrap gap-3">
        {can(profile, "reports:read") && (
          <Link href="/reports" className="rounded-xl border border-line bg-white px-4 py-3 text-sm font-medium text-forest hover:bg-mint">
            View reports →
          </Link>
        )}
      </div>

      <section aria-label="Not yet available" className="grid gap-3 md:grid-cols-2">
        <NotAvailableCard
          title="Municipality-level jurisdiction"
          reason="No municipality data model exists yet; access is scoped to your assigned district."
        />
        <NotAvailableCard
          title="Civic maintenance tracking"
          reason="No maintenance or repair-log endpoint exists in the backend yet."
        />
      </section>
    </div>
  );
}

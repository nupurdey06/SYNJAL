"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { isTicket } from "@/components/requests/category";
import { Badge } from "@/components/ui/Badge";
import { type Column } from "@/components/ui/DataTable";
import { DateText } from "@/components/ui/DateText";
import { fmtNum } from "@/components/ui/format";
import { StatCard } from "@/components/ui/StatCard";
import { ErrorState, StaleIndicator } from "@/components/ui/states";
import { STALE_TIMES, useItemQuery, usePagedQuery } from "@/hooks/useApi";
import { can, roleLabel } from "@/lib/permissions";
import { useAuth } from "@/providers/AuthProvider";
import type {
  AuditLog,
  Authority,
  DashboardSummary,
  EscalatedRequest,
  IrrigationRequest,
  ReportSummary,
  Scheme,
} from "@/types/domain";
import { KpiGrid, RecentTable } from "./shared";

interface ActorSummary {
  key: string;
  actorName: string;
  actorRole: string;
  actions: number;
  lastAction: string;
  lastTimestamp: string;
}

export function DistrictMagistrateDashboard() {
  const router = useRouter();
  const { profile } = useAuth();

  const summary = useItemQuery<DashboardSummary>("/dashboard/summary", can(profile, "dashboard:read"), STALE_TIMES.dashboard);
  const myQueue = usePagedQuery<IrrigationRequest>(
    "/irrigation-requests",
    { stage: "assigned_to_dm", page: 1, limit: 5 },
    { enabled: can(profile, "requests:read"), staleTime: STALE_TIMES.list },
  );
  const awaitingVerify = usePagedQuery<IrrigationRequest>(
    "/irrigation-requests",
    { stage: "work_done", page: 1, limit: 5 },
    { enabled: can(profile, "requests:read"), staleTime: STALE_TIMES.list },
  );
  const escalations = usePagedQuery<EscalatedRequest>(
    "/escalations",
    { page: 1, limit: 50 },
    { enabled: can(profile, "escalations:read"), staleTime: STALE_TIMES.list },
  );
  const schemes = usePagedQuery<Scheme>(
    "/schemes",
    { page: 1, limit: 5 },
    { enabled: can(profile, "schemes:read"), staleTime: STALE_TIMES.reference },
  );
  const reports = useItemQuery<ReportSummary>("/reports/summary", can(profile, "reports:read"), STALE_TIMES.dashboard);
  const audits = usePagedQuery<AuditLog>(
    "/audit-logs",
    { page: 1, limit: 50 },
    { enabled: can(profile, "audit_logs:read"), staleTime: STALE_TIMES.list },
  );
  const team = usePagedQuery<Authority>(
    "/authorities",
    { page: 1, limit: 10 },
    { enabled: can(profile, "authorities:read"), staleTime: STALE_TIMES.list },
  );

  const escalationSplit = useMemo(() => {
    const rows = escalations.data?.rows ?? [];
    return {
      l1: rows.filter((r) => r.escalation_level === 1).length,
      l2: rows.filter((r) => r.escalation_level >= 2).length,
    };
  }, [escalations.data?.rows]);

  const officerActivity = useMemo<ActorSummary[]>(() => {
    const map = new Map<string, ActorSummary>();
    for (const row of audits.data?.rows ?? []) {
      const key = row.actor_user_id ?? `${row.actor_name}:${row.actor_role}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key,
          actorName: row.actor_name,
          actorRole: row.actor_role,
          actions: 1,
          lastAction: row.action,
          lastTimestamp: row.timestamp,
        });
      } else {
        existing.actions += 1;
      }
    }
    return Array.from(map.values()).slice(0, 8);
  }, [audits.data?.rows]);

  const requestCols: Column<IrrigationRequest>[] = [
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

  const schemeCols: Column<Scheme>[] = [
    { key: "c", header: "Code", cell: (s) => s.code },
    { key: "n", header: "Scheme", cell: (s) => <span className="font-medium">{s.name}</span> },
    { key: "p", header: "Pumps", cell: (s) => fmtNum(s.total_pumps), className: "text-right" },
    { key: "d", header: "Discharge (L/s)", cell: (s) => fmtNum(s.discharge_capacity_lps), className: "text-right" },
  ];

  const activityCols: Column<ActorSummary>[] = [
    { key: "n", header: "Official", cell: (a) => <span className="font-medium">{a.actorName}</span> },
    { key: "r", header: "Role", cell: (a) => roleLabel(a.actorRole) },
    { key: "c", header: "Recent events", cell: (a) => fmtNum(a.actions), className: "text-right" },
    { key: "l", header: "Latest action", cell: (a) => a.lastAction },
    { key: "t", header: "Last seen", cell: (a) => <DateText iso={a.lastTimestamp} /> },
  ];

  const teamCols: Column<Authority>[] = [
    { key: "n", header: "Name", cell: (a) => <span className="font-medium">{a.full_name}</span> },
    { key: "r", header: "Role", cell: (a) => roleLabel(a.role) },
    { key: "s", header: "Status", cell: (a) => <Badge tone={a.is_active ? "success" : "neutral"}>{a.is_active ? "Active" : "Deactivated"}</Badge> },
  ];

  const s = summary.data;
  const rep = reports.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">District-scoped decision queue, verifications, escalations, and subordinate activity.</p>
        <StaleIndicator isFetching={summary.isFetching} dataUpdatedAt={summary.dataUpdatedAt} />
      </div>

      {summary.error ? (
        <ErrorState error={summary.error} onRetry={() => summary.refetch()} />
      ) : (
        <KpiGrid label="District summary" columns={5}>
          <StatCard label="Farmers" value={fmtNum(s?.farmers)} loading={summary.isLoading} />
          <StatCard label="Schemes" value={fmtNum(s?.schemes)} loading={summary.isLoading} />
          <StatCard label="Pumps" value={fmtNum(s?.pumps)} loading={summary.isLoading} />
          <StatCard label="Assigned queue" value={fmtNum(myQueue.data?.meta.total)} hint="Awaiting your decision" loading={myQueue.isLoading} />
          <StatCard label="Awaiting verification" value={fmtNum(awaitingVerify.data?.meta.total)} hint="Work reported done" loading={awaitingVerify.isLoading} />
        </KpiGrid>
      )}

      <section aria-label="Escalation and report metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Escalated L1" value={fmtNum(escalationSplit.l1)} hint="5 h SLA breached" loading={escalations.isLoading} />
        <StatCard label="Escalated L2" value={fmtNum(escalationSplit.l2)} hint="48 h SLA breached" loading={escalations.isLoading} />
        <StatCard
          label="Approval rate"
          value={rep?.requests.approvalRate == null ? "—" : fmtNum(rep.requests.approvalRate * 100)}
          unit={rep?.requests.approvalRate == null ? undefined : "%"}
          hint="Of decided requests"
          loading={reports.isLoading}
        />
        <StatCard
          label="Avg hours to decision"
          value={fmtNum(rep?.requests.avgHoursToDecision)}
          unit={rep?.requests.avgHoursToDecision == null ? undefined : "h"}
          loading={reports.isLoading}
        />
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <RecentTable
          title="My decision queue"
          description="Requests and tickets assigned to you at the DM review stage."
          viewAllHref="/irrigation-requests?stage=assigned_to_dm"
          columns={requestCols}
          rows={myQueue.data?.rows}
          rowKey={(r) => r.id}
          loading={myQueue.isLoading}
          error={myQueue.error}
          onRetry={() => myQueue.refetch()}
          onRowClick={(r) => router.push(`/irrigation-requests/${encodeURIComponent(r.id)}`)}
          emptyTitle="No requests awaiting your decision"
        />

        <RecentTable
          title="Awaiting verification"
          description="Sector work completed and waiting for your final verification or send-back."
          viewAllHref="/irrigation-requests?stage=work_done"
          columns={requestCols}
          rows={awaitingVerify.data?.rows}
          rowKey={(r) => r.id}
          loading={awaitingVerify.isLoading}
          error={awaitingVerify.error}
          onRetry={() => awaitingVerify.refetch()}
          onRowClick={(r) => router.push(`/irrigation-requests/${encodeURIComponent(r.id)}`)}
          emptyTitle="No items awaiting verification"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <RecentTable
          title="District escalations (L1 / L2)"
          viewAllHref="/escalations"
          columns={escalationCols}
          rows={escalations.data?.rows.slice(0, 5)}
          rowKey={(r) => r.id}
          loading={escalations.isLoading}
          error={escalations.error}
          onRetry={() => escalations.refetch()}
          onRowClick={(r) => router.push(`/irrigation-requests/${encodeURIComponent(r.id)}`)}
          emptyTitle="No escalated requests"
        />

        <RecentTable
          title="Schemes in district"
          viewAllHref="/schemes"
          columns={schemeCols}
          rows={schemes.data?.rows}
          rowKey={(sRow) => sRow.id}
          loading={schemes.isLoading}
          error={schemes.error}
          onRetry={() => schemes.refetch()}
          onRowClick={(sRow) => router.push(`/schemes/${encodeURIComponent(sRow.id)}`)}
          emptyTitle="No schemes in district"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <RecentTable
          title="Official activity (from district audit log)"
          description="Derived from the latest 50 audit events in your district."
          viewAllHref="/audit-logs"
          columns={activityCols}
          rows={officerActivity}
          rowKey={(a) => a.key}
          loading={audits.isLoading}
          error={audits.error}
          onRetry={() => audits.refetch()}
          emptyTitle="No recent activity recorded"
        />

        <RecentTable
          title="District team"
          description="Officials provisioned in your district."
          viewAllHref="/authorities"
          viewAllLabel="Manage team →"
          columns={teamCols}
          rows={team.data?.rows}
          rowKey={(a) => a.id}
          loading={team.isLoading}
          error={team.error}
          onRetry={() => team.refetch()}
          emptyTitle="No district team accounts yet"
        />
      </div>

      <div className="flex flex-wrap gap-3">
        <Link href="/reports" className="rounded-xl border border-line bg-white px-4 py-3 text-sm font-medium text-forest hover:bg-mint">
          Open district reports →
        </Link>
        <Link href="/authorities" className="rounded-xl border border-line bg-white px-4 py-3 text-sm font-medium text-forest hover:bg-mint">
          Manage district officials →
        </Link>
      </div>
    </div>
  );
}

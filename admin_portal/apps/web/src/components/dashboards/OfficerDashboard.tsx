"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isTicket } from "@/components/requests/category";
import { stageLabel, stageOf } from "@/components/requests/workflow";
import { Badge, DataOriginBadge } from "@/components/ui/Badge";
import { type Column } from "@/components/ui/DataTable";
import { DateText } from "@/components/ui/DateText";
import { fmtNum } from "@/components/ui/format";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatCard } from "@/components/ui/StatCard";
import { ErrorState, StaleIndicator } from "@/components/ui/states";
import { STALE_TIMES, useItemQuery, usePagedQuery } from "@/hooks/useApi";
import { can } from "@/lib/permissions";
import { useAuth } from "@/providers/AuthProvider";
import type { AuditLog, DashboardSummary, EscalatedRequest, IrrigationRequest, Pump, Telemetry } from "@/types/domain";
import { ChartCard, KpiGrid, NotAvailableCard, RecentTable } from "./shared";

const TelemetryChart = dynamic(() => import("@/components/charts/TelemetryChart"), {
  ssr: false,
  loading: () => <Skeleton className="h-72 w-full" />,
});

export function OfficerDashboard() {
  const router = useRouter();
  const { profile } = useAuth();

  const summary = useItemQuery<DashboardSummary>("/dashboard/summary", can(profile, "dashboard:read"), STALE_TIMES.dashboard);
  const requests = usePagedQuery<IrrigationRequest>(
    "/irrigation-requests",
    { page: 1, limit: 5 },
    { enabled: can(profile, "requests:read"), staleTime: STALE_TIMES.list },
  );
  const escalations = usePagedQuery<EscalatedRequest>(
    "/escalations",
    { page: 1, limit: 5 },
    { enabled: can(profile, "escalations:read"), staleTime: STALE_TIMES.list },
  );
  const pumps = usePagedQuery<Pump>(
    "/pumps",
    { page: 1, limit: 5 },
    { enabled: can(profile, "pumps:read"), staleTime: STALE_TIMES.reference },
  );
  const firstPumpId = pumps.data?.rows[0]?.id;
  const telemetry = useItemQuery<{ pump: Pump; readings: Telemetry[] }>(
    `/pumps/${encodeURIComponent(firstPumpId ?? "")}/telemetry?limit=30`,
    Boolean(firstPumpId) && can(profile, "monitoring:read"),
    STALE_TIMES.dashboard,
  );
  const audits = usePagedQuery<AuditLog>(
    "/audit-logs",
    { page: 1, limit: 5 },
    { enabled: can(profile, "audit_logs:read"), staleTime: STALE_TIMES.list },
  );

  const reqCols: Column<IrrigationRequest>[] = [
    { key: "id", header: "Request", cell: (r) => <span className="font-mono text-xs">{r.id}</span> },
    { key: "k", header: "Type", cell: (r) => <Badge tone={isTicket(r) ? "info" : "neutral"}>{isTicket(r) ? "Ticket" : "Water"}</Badge> },
    { key: "c", header: "Crop / Subject", cell: (r) => r.crop_name },
    { key: "w", header: "Stage", cell: (r) => stageLabel(stageOf(r)) },
    { key: "t", header: "Submitted", cell: (r) => <DateText iso={r.submitted_at} /> },
  ];

  const escCols: Column<EscalatedRequest>[] = [
    { key: "id", header: "Request", cell: (r) => <span className="font-mono text-xs">{r.id}</span> },
    { key: "f", header: "Farmer", cell: (r) => r.farmer_name },
    { key: "l", header: "Level", cell: (r) => <Badge tone={r.escalation_level >= 2 ? "danger" : "warning"}>{`L${r.escalation_level}`}</Badge> },
    { key: "e", header: "Escalated", cell: (r) => <DateText iso={r.escalated_at} /> },
  ];

  const auditCols: Column<AuditLog>[] = [
    { key: "t", header: "Time", cell: (l) => <DateText iso={l.timestamp} /> },
    { key: "x", header: "Action", cell: (l) => <span className="font-medium">{l.action}</span> },
    { key: "e", header: "Target", cell: (l) => `${l.target_entity} · ${l.target_id}` },
  ];

  const s = summary.data;
  const origin = telemetry.data?.readings[0]?.dataOrigin;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">Assigned sector work, district escalations, pump telemetry, scheduling, and your action history.</p>
        <StaleIndicator isFetching={summary.isFetching} dataUpdatedAt={summary.dataUpdatedAt} />
      </div>

      {summary.error ? (
        <ErrorState error={summary.error} onRetry={() => summary.refetch()} />
      ) : (
        <KpiGrid label="District summary" columns={5}>
          <StatCard label="Farmers" value={fmtNum(s?.farmers)} loading={summary.isLoading} />
          <StatCard label="Schemes" value={fmtNum(s?.schemes)} loading={summary.isLoading} />
          <StatCard label="Pumps" value={fmtNum(s?.pumps)} loading={summary.isLoading} />
          <StatCard label="Assigned to you" value={fmtNum(requests.data?.meta.total)} loading={requests.isLoading} />
          <StatCard label="Escalated in district" value={fmtNum(escalations.data?.meta.total)} loading={escalations.isLoading} />
        </KpiGrid>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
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
          title="District escalations"
          viewAllHref="/escalations"
          columns={escCols}
          rows={escalations.data?.rows}
          rowKey={(r) => r.id}
          loading={escalations.isLoading}
          error={escalations.error}
          onRetry={() => escalations.refetch()}
          onRowClick={(r) => router.push(`/irrigation-requests/${encodeURIComponent(r.id)}`)}
          emptyTitle="No escalated requests"
        />
      </div>

      <ChartCard
        title={telemetry.data ? `Pump telemetry — ${telemetry.data.pump.name}` : "Pump telemetry preview"}
        description="Latest stored telemetry readings for the first registered pump in your district."
        badge={origin && origin !== "UNSPECIFIED" ? <DataOriginBadge origin={origin} /> : origin === "UNSPECIFIED" ? <Badge tone="warning">Source not recorded</Badge> : undefined}
        loading={pumps.isLoading || (Boolean(firstPumpId) && telemetry.isLoading)}
        error={telemetry.error}
        onRetry={() => telemetry.refetch()}
        empty={!firstPumpId || (telemetry.data?.readings.length ?? 0) === 0}
        emptyTitle="No telemetry readings available"
        emptyDescription="Select a pump in Pump Monitoring once telemetry rows are recorded."
      >
        {telemetry.data && <TelemetryChart readings={telemetry.data.readings} />}
      </ChartCard>

      <RecentTable
        title="My recent actions"
        description="Audit events recorded under your account."
        viewAllHref="/audit-logs"
        columns={auditCols}
        rows={audits.data?.rows}
        rowKey={(l) => l.id}
        loading={audits.isLoading}
        error={audits.error}
        onRetry={() => audits.refetch()}
        emptyTitle="No recent actions recorded"
      />

      <div className="flex flex-wrap gap-3">
        {can(profile, "schedules:read") && (
          <Link href="/scheduler" className="rounded-xl border border-line bg-white px-4 py-3 text-sm font-medium text-forest hover:bg-mint">
            Open Smart Scheduler →
          </Link>
        )}
        {can(profile, "pumps:read") && (
          <Link href="/pumps" className="rounded-xl border border-line bg-white px-4 py-3 text-sm font-medium text-forest hover:bg-mint">
            View all pumps →
          </Link>
        )}
      </div>

      <NotAvailableCard
        title="Field inspection checklists"
        reason="No dedicated field-inspection table exists in the backend yet; use request workflow completion notes for field updates."
      />
    </div>
  );
}

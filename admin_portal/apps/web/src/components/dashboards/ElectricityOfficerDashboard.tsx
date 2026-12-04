"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { stageLabel, stageOf } from "@/components/requests/workflow";
import { Badge, DataOriginBadge } from "@/components/ui/Badge";
import { type Column } from "@/components/ui/DataTable";
import { DateText } from "@/components/ui/DateText";
import { fmtNum } from "@/components/ui/format";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatCard } from "@/components/ui/StatCard";
import { ErrorState, StaleIndicator } from "@/components/ui/states";
import { STALE_TIMES, useItemQuery, usePagedQuery } from "@/hooks/useApi";
import { can } from "@/lib/permissions";
import { useAuth } from "@/providers/AuthProvider";
import type {
  DashboardSummary,
  IrrigationRequest,
  Pump,
  ReportSummary,
  Telemetry,
  WaterAudit,
} from "@/types/domain";
import { ChartCard, KpiGrid, NotAvailableCard, RecentTable } from "./shared";

const TelemetryChart = dynamic(() => import("@/components/charts/TelemetryChart"), {
  ssr: false,
  loading: () => <Skeleton className="h-72 w-full" />,
});

export function ElectricityOfficerDashboard() {
  const router = useRouter();
  const { profile } = useAuth();
  const [selectedPumpId, setSelectedPumpId] = useState("");

  const summary = useItemQuery<DashboardSummary>("/dashboard/summary", can(profile, "dashboard:read"), STALE_TIMES.dashboard);
  const reports = useItemQuery<ReportSummary>("/reports/summary", can(profile, "reports:read"), STALE_TIMES.dashboard);
  const pumps = usePagedQuery<Pump>(
    "/pumps",
    { page: 1, limit: 20 },
    { enabled: can(profile, "pumps:read"), staleTime: STALE_TIMES.reference },
  );
  const activePumpId = selectedPumpId || pumps.data?.rows[0]?.id || "";
  const telemetry = useItemQuery<{ pump: Pump; readings: Telemetry[] }>(
    `/pumps/${encodeURIComponent(activePumpId)}/telemetry?limit=40`,
    Boolean(activePumpId) && can(profile, "monitoring:read"),
    STALE_TIMES.dashboard,
  );
  const audits = usePagedQuery<WaterAudit>(
    "/water-audits",
    { page: 1, limit: 5 },
    { enabled: can(profile, "water_audits:read"), staleTime: STALE_TIMES.list },
  );
  const tickets = usePagedQuery<IrrigationRequest>(
    "/irrigation-requests",
    { category: "electricity", page: 1, limit: 5 },
    { enabled: can(profile, "requests:read"), staleTime: STALE_TIMES.list },
  );

  const latestReading = telemetry.data?.readings[0];
  const origin = latestReading?.dataOrigin;
  const we = reports.data?.waterEnergy;

  const auditCols: Column<WaterAudit>[] = [
    { key: "p", header: "Period", cell: (a) => `${a.period_start} → ${a.period_end}` },
    { key: "e", header: "Energy (kWh)", cell: (a) => fmtNum(a.energy_consumed_kwh), className: "text-right" },
    { key: "i", header: "kWh / 1000 L", cell: (a) => fmtNum(a.energy_intensity_kwh_per_1000l), className: "text-right" },
    { key: "l", header: "Loss (%)", cell: (a) => fmtNum(a.loss_percentage), className: "text-right" },
    { key: "c", header: "Classification", cell: (a) => <Badge>{a.audit_classification}</Badge> },
  ];

  const ticketCols: Column<IrrigationRequest>[] = [
    { key: "id", header: "Ticket", cell: (r) => <span className="font-mono text-xs">{r.id}</span> },
    { key: "f", header: "Farmer", cell: (r) => r.farmer_name },
    { key: "s", header: "Subject", cell: (r) => r.crop_name },
    { key: "i", header: "Issue", cell: (r) => r.crop_stage, className: "text-muted" },
    { key: "w", header: "Stage", cell: (r) => stageLabel(stageOf(r)) },
    { key: "t", header: "Submitted", cell: (r) => <DateText iso={r.submitted_at} /> },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">Pump power telemetry, stored water-energy intensity, loss %, and assigned electricity tickets.</p>
        <StaleIndicator isFetching={reports.isFetching || telemetry.isFetching} dataUpdatedAt={reports.dataUpdatedAt} />
      </div>

      {reports.error ? (
        <ErrorState error={reports.error} onRetry={() => reports.refetch()} />
      ) : (
        <KpiGrid label="Water and energy summary" columns={4}>
          <StatCard label="Registered pumps" value={fmtNum(summary.data?.pumps)} loading={summary.isLoading} />
          <StatCard label="Energy consumed" value={fmtNum(we?.energyKwh)} unit={we ? "kWh" : undefined} hint="From valid stored audits" loading={reports.isLoading} />
          <StatCard
            label="Energy intensity"
            value={fmtNum(we?.energyIntensityKwhPer1000L)}
            unit={we?.energyIntensityKwhPer1000L != null ? "kWh / 1000 L" : undefined}
            loading={reports.isLoading}
          />
          <StatCard
            label="Water loss"
            value={fmtNum(we?.lossPercent)}
            unit={we?.lossPercent != null ? "%" : undefined}
            hint={we ? `${we.audits} valid audit(s)` : undefined}
            loading={reports.isLoading}
          />
        </KpiGrid>
      )}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-ink">Pump telemetry:</span>
            <Select
              label="Select pump for telemetry"
              value={activePumpId}
              onChange={(e) => setSelectedPumpId(e.target.value)}
            >
              {(pumps.data?.rows.length ?? 0) === 0 ? (
                <option value="">No pumps registered</option>
              ) : (
                pumps.data?.rows.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({fmtNum(p.rating_kw)} kW)
                  </option>
                ))
              )}
            </Select>
          </div>
          {latestReading && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
              <span>Latest power: <strong className="text-ink">{fmtNum(latestReading.power_kw)} kW</strong></span>
              <span>Cumulative: <strong className="text-ink">{fmtNum(latestReading.cumulative_energy_kwh)} kWh</strong></span>
            </div>
          )}
        </div>

        <ChartCard
          title={telemetry.data ? `${telemetry.data.pump.name} — power & flow` : "Pump telemetry"}
          description="Recent readings from /pumps/:id/telemetry."
          badge={
            origin === "UNSPECIFIED" ? (
              <Badge tone="warning">Source not recorded</Badge>
            ) : origin ? (
              <DataOriginBadge origin={origin} />
            ) : undefined
          }
          loading={pumps.isLoading || (Boolean(activePumpId) && telemetry.isLoading)}
          error={telemetry.error}
          onRetry={() => telemetry.refetch()}
          empty={!activePumpId || (telemetry.data?.readings.length ?? 0) === 0}
          emptyTitle="No telemetry recorded for this pump"
        >
          {telemetry.data && <TelemetryChart readings={telemetry.data.readings} />}
        </ChartCard>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <RecentTable
          title="Assigned electricity tickets"
          viewAllHref="/irrigation-requests?category=electricity"
          columns={ticketCols}
          rows={tickets.data?.rows}
          rowKey={(r) => r.id}
          loading={tickets.isLoading}
          error={tickets.error}
          onRetry={() => tickets.refetch()}
          onRowClick={(r) => router.push(`/irrigation-requests/${encodeURIComponent(r.id)}`)}
          emptyTitle="No electricity tickets assigned"
        />

        <RecentTable
          title="Stored water-energy audits"
          viewAllHref="/water-energy"
          columns={auditCols}
          rows={audits.data?.rows}
          rowKey={(a) => a.id}
          loading={audits.isLoading}
          error={audits.error}
          onRetry={() => audits.refetch()}
          emptyTitle="No water-energy audits stored"
        />
      </div>

      <NotAvailableCard
        title="Abnormal consumption anomaly alerts"
        reason="No automated anomaly detection rule or threshold exists in the backend yet. Inspect raw telemetry and stored audit records instead."
      />
    </div>
  );
}

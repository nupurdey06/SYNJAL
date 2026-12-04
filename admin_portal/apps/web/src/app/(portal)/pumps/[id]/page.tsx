"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Badge, DataOriginBadge } from "@/components/ui/Badge";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { DateText } from "@/components/ui/DateText";
import { fmtNum } from "@/components/ui/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatCard } from "@/components/ui/StatCard";
import { EmptyState, ErrorState, StaleIndicator } from "@/components/ui/states";
import { STALE_TIMES, useItemQuery } from "@/hooks/useApi";
import type { Pump, Telemetry } from "@/types/domain";

const TelemetryChart = dynamic(() => import("@/components/charts/TelemetryChart"), {
  ssr: false,
  loading: () => <Skeleton className="h-72 w-full" />,
});

const originCell = (r: Telemetry) =>
  r.dataOrigin === "UNSPECIFIED" ? <Badge tone="warning">Source not recorded</Badge> : <DataOriginBadge origin={r.dataOrigin} />;

const columns: Column<Telemetry>[] = [
  { key: "t", header: "Time (IST)", cell: (r) => <DateText iso={r.timestamp} /> },
  { key: "o", header: "Origin", cell: originCell },
  { key: "p", header: "Power (kW)", cell: (r) => fmtNum(r.power_kw), className: "text-right" },
  { key: "f", header: "Flow (L/s)", cell: (r) => fmtNum(r.flow_rate_lps), className: "text-right" },
  { key: "b", header: "Pressure (bar)", cell: (r) => fmtNum(r.delivery_pressure_bar), className: "text-right" },
  { key: "m", header: "Motor temp (°C)", cell: (r) => fmtNum(r.motor_temp_celsius), className: "text-right" },
  { key: "e", header: "Cumulative (kWh)", cell: (r) => fmtNum(r.cumulative_energy_kwh), className: "text-right" },
];

export default function PumpDetailPage() {
  const { id } = useParams<{ id: string }>();
  const q = useItemQuery<{ pump: Pump; readings: Telemetry[] }>(
    `/pumps/${encodeURIComponent(id)}/telemetry?limit=100`,
    true,
    STALE_TIMES.list,
  );
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Skeleton className="h-64 w-full" />;

  const { pump, readings } = q.data;
  const latest = readings[0];
  const hasSimulated = readings.some((r) => r.dataOrigin === "SIMULATED");

  return (
    <div className="space-y-6">
      <PageHeader
        title={pump.name}
        description={`Registered status: ${pump.status} · Rated ${fmtNum(pump.rating_kw)} kW · ${fmtNum(pump.flow_rate_lps)} L/s`}
        actions={
          <div className="flex items-center gap-3">
            <StaleIndicator isFetching={q.isFetching} dataUpdatedAt={q.dataUpdatedAt} />
            <Link href="/pumps" className="text-sm font-medium text-brand hover:underline">
              ← All pumps
            </Link>
          </div>
        }
      />

      {hasSimulated && (
        <p role="status" className="rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-xs font-medium text-[#8a5a0b] dark:text-warning">
          Simulated telemetry notice: one or more readings are flagged as simulated and must not be treated as physical field measurements.
        </p>
      )}

      {latest && (
        <section aria-label="Latest reading" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Latest power" value={fmtNum(latest.power_kw)} unit="kW" />
          <StatCard label="Latest flow" value={fmtNum(latest.flow_rate_lps)} unit="L/s" />
          <StatCard label="Cumulative energy" value={fmtNum(latest.cumulative_energy_kwh)} unit="kWh" />
          <StatCard label="Motor temperature" value={fmtNum(latest.motor_temp_celsius)} unit="°C" />
        </section>
      )}

      {readings.length === 0 ? (
        <EmptyState
          title="No telemetry recorded"
          description="No readings have been stored for this pump. Nothing is estimated in their place."
        />
      ) : (
        <>
          <div className="rounded-xl border border-line bg-white p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">Power &amp; flow telemetry</h2>
              {latest && originCell(latest)}
            </div>
            <TelemetryChart readings={readings} />
          </div>
          <DataTable
            columns={columns}
            rows={readings}
            rowKey={(r) => String(r.id)}
            mobileCard={(r) => (
              <div className="space-y-1.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <DateText iso={r.timestamp} className="text-xs text-muted" />
                  {originCell(r)}
                </div>
                <p className="font-medium text-ink">
                  {fmtNum(r.power_kw)} kW · {fmtNum(r.flow_rate_lps)} L/s · {fmtNum(r.cumulative_energy_kwh)} kWh
                </p>
                <p className="text-xs text-muted">
                  Pressure {fmtNum(r.delivery_pressure_bar)} bar · Motor {fmtNum(r.motor_temp_celsius)} °C
                </p>
              </div>
            )}
          />
        </>
      )}
    </div>
  );
}

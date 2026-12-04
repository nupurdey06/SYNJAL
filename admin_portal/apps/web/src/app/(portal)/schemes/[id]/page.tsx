"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Badge, type Tone } from "@/components/ui/Badge";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { DetailList } from "@/components/ui/DetailList";
import { fmtNum } from "@/components/ui/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { ErrorState, StaleIndicator } from "@/components/ui/states";
import { STALE_TIMES, useItemQuery } from "@/hooks/useApi";
import { can } from "@/lib/permissions";
import { useAuth } from "@/providers/AuthProvider";
import type { Pump, Scheme } from "@/types/domain";

const pumpTone = (status: string): Tone => {
  const s = status.toLowerCase();
  if (s === "running") return "success";
  if (s === "idle") return "info";
  if (s === "maintenance") return "warning";
  if (s === "fault" || s === "faulted" || s === "offline") return "danger";
  return "neutral";
};

const pumpCols: Column<Pump>[] = [
  { key: "n", header: "Pump", cell: (p) => <span className="font-medium">{p.name}</span> },
  { key: "kw", header: "Rating (kW)", cell: (p) => fmtNum(p.rating_kw), className: "text-right" },
  { key: "fl", header: "Flow (L/s)", cell: (p) => fmtNum(p.flow_rate_lps), className: "text-right" },
  { key: "hd", header: "Head (m)", cell: (p) => fmtNum(p.head_meters), className: "text-right" },
  { key: "st", header: "Status", cell: (p) => <Badge tone={pumpTone(p.status)}>{p.status}</Badge> },
];

export default function SchemeDetailPage() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const { profile } = useAuth();
  const q = useItemQuery<Scheme & { pumps: Pump[] }>(`/schemes/${encodeURIComponent(id)}`, true, STALE_TIMES.reference);
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Skeleton className="h-40 w-full" />;

  const s = q.data;
  return (
    <div className="space-y-6">
      <PageHeader
        title={s.name}
        description={`Scheme ${s.code}`}
        actions={
          <div className="flex items-center gap-3">
            <StaleIndicator isFetching={q.isFetching} dataUpdatedAt={q.dataUpdatedAt} />
            <Link href="/schemes" className="text-sm font-medium text-brand hover:underline">
              ← All schemes
            </Link>
          </div>
        }
      />

      <div className="rounded-xl border border-line bg-white p-5">
        <DetailList
          items={[
            ["Source", s.source_river_canal],
            ["Installed capacity", `${fmtNum(s.installed_capacity_kw)} kW`],
            ["Discharge capacity", `${fmtNum(s.discharge_capacity_lps)} L/s`],
            ["Command area", `${fmtNum(s.command_area_hectares)} ha`],
            ["Pumps (registered)", fmtNum(s.total_pumps)],
          ]}
        />
      </div>

      <div className="flex flex-wrap gap-3">
        {can(profile, "water_audits:read") && (
          <Link
            href={`/water-energy?schemeId=${encodeURIComponent(s.id)}`}
            className="rounded-xl border border-line bg-white px-4 py-2.5 text-sm font-medium text-forest hover:bg-mint"
          >
            Water-energy &amp; allocation →
          </Link>
        )}
        {can(profile, "schedules:read") && (
          <Link
            href={`/scheduler?schemeId=${encodeURIComponent(s.id)}`}
            className="rounded-xl border border-line bg-white px-4 py-2.5 text-sm font-medium text-forest hover:bg-mint"
          >
            Open Smart Scheduler →
          </Link>
        )}
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-navy">Registered pumps ({s.pumps.length})</h2>
        <DataTable
          columns={pumpCols}
          rows={s.pumps}
          rowKey={(p) => p.id}
          onRowClick={can(profile, "pumps:read") ? (p) => router.push(`/pumps/${encodeURIComponent(p.id)}`) : undefined}
          emptyTitle="No pumps registered for this scheme"
        />
      </section>
    </div>
  );
}

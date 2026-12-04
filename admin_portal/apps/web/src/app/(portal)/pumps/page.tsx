"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Badge, type Tone } from "@/components/ui/Badge";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { fmtNum } from "@/components/ui/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { StaleIndicator } from "@/components/ui/states";
import { STALE_TIMES, usePagedQuery } from "@/hooks/useApi";
import { useSchemes } from "@/hooks/useSchemes";
import type { Pump } from "@/types/domain";

const pumpTone = (status: string): Tone => {
  const s = status.toLowerCase();
  if (s === "running") return "success";
  if (s === "idle") return "info";
  if (s === "maintenance") return "warning";
  if (s === "fault" || s === "faulted" || s === "offline") return "danger";
  return "neutral";
};

function PumpsContent() {
  const router = useRouter();
  const search = useSearchParams();
  const page = Math.max(1, Number(search.get("page") ?? "1") || 1);
  const q = usePagedQuery<Pump>("/pumps", { page, limit: 20 }, { staleTime: STALE_TIMES.list });
  const schemes = useSchemes();
  const schemeName = (id: string | null) =>
    id ? (schemes.data?.find((s) => s.id === id)?.name ?? id) : "—";

  const columns: Column<Pump>[] = [
    { key: "n", header: "Pump", cell: (p) => <span className="font-medium">{p.name}</span> },
    { key: "s", header: "Scheme", cell: (p) => schemeName(p.scheme_id) },
    { key: "st", header: "Registered status", cell: (p) => <Badge tone={pumpTone(p.status)}>{p.status}</Badge> },
    { key: "kw", header: "Rating (kW)", cell: (p) => fmtNum(p.rating_kw), className: "text-right" },
    { key: "fl", header: "Rated flow (L/s)", cell: (p) => fmtNum(p.flow_rate_lps), className: "text-right" },
    { key: "hd", header: "Head (m)", cell: (p) => fmtNum(p.head_meters), className: "text-right" },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Pump Monitoring"
        description="Registered pumps. Status shown is the stored record, not a live reading. Open a pump for telemetry."
        actions={<StaleIndicator isFetching={q.isFetching} dataUpdatedAt={q.dataUpdatedAt} />}
      />
      <DataTable
        columns={columns}
        rows={q.data?.rows}
        rowKey={(p) => p.id}
        loading={q.isLoading}
        errorObj={q.error}
        onRetry={() => q.refetch()}
        onRowClick={(p) => router.push(`/pumps/${encodeURIComponent(p.id)}`)}
        emptyTitle="No pumps found"
        mobileCard={(p) => (
          <div className="space-y-1.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-ink">{p.name}</span>
              <Badge tone={pumpTone(p.status)}>{p.status}</Badge>
            </div>
            <p className="text-xs text-muted">{schemeName(p.scheme_id)}</p>
            <p className="text-xs text-muted">
              {fmtNum(p.rating_kw)} kW · {fmtNum(p.flow_rate_lps)} L/s · Head {fmtNum(p.head_meters)} m
            </p>
          </div>
        )}
      />
      {q.data && (
        <Pagination
          meta={q.data.meta}
          onPageChange={(p) => router.replace(p <= 1 ? "/pumps" : `/pumps?page=${p}`)}
        />
      )}
    </div>
  );
}

export default function PumpsPage() {
  return (
    <Suspense fallback={null}>
      <PumpsContent />
    </Suspense>
  );
}

"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { fmtNum } from "@/components/ui/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { StaleIndicator } from "@/components/ui/states";
import { STALE_TIMES, usePagedQuery } from "@/hooks/useApi";
import type { Scheme } from "@/types/domain";

const columns: Column<Scheme>[] = [
  { key: "code", header: "Code", cell: (s) => <span className="font-mono text-xs">{s.code}</span> },
  { key: "name", header: "Scheme", cell: (s) => <span className="font-medium">{s.name}</span> },
  { key: "src", header: "Source", cell: (s) => s.source_river_canal },
  { key: "cap", header: "Installed (kW)", cell: (s) => fmtNum(s.installed_capacity_kw), className: "text-right" },
  { key: "dis", header: "Discharge (L/s)", cell: (s) => fmtNum(s.discharge_capacity_lps), className: "text-right" },
  { key: "area", header: "Command area (ha)", cell: (s) => fmtNum(s.command_area_hectares), className: "text-right" },
  { key: "pumps", header: "Pumps", cell: (s) => fmtNum(s.total_pumps), className: "text-right" },
];

function SchemesContent() {
  const router = useRouter();
  const search = useSearchParams();
  const page = Math.max(1, Number(search.get("page") ?? "1") || 1);
  const q = usePagedQuery<Scheme>("/schemes", { page, limit: 20 }, { staleTime: STALE_TIMES.reference });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Schemes"
        description="Lift irrigation schemes in your jurisdiction."
        actions={<StaleIndicator isFetching={q.isFetching} dataUpdatedAt={q.dataUpdatedAt} />}
      />
      <DataTable
        columns={columns}
        rows={q.data?.rows}
        rowKey={(s) => s.id}
        loading={q.isLoading}
        errorObj={q.error}
        onRetry={() => q.refetch()}
        onRowClick={(s) => router.push(`/schemes/${encodeURIComponent(s.id)}`)}
        emptyTitle="No schemes found"
        mobileCard={(s) => (
          <div className="space-y-1 text-sm">
            <p className="font-mono text-xs text-muted">{s.code}</p>
            <p className="font-semibold text-ink">{s.name}</p>
            <p className="text-xs text-muted">Source: {s.source_river_canal}</p>
            <p className="text-xs text-muted">
              {fmtNum(s.installed_capacity_kw)} kW · {fmtNum(s.discharge_capacity_lps)} L/s · {fmtNum(s.total_pumps)} pumps
            </p>
          </div>
        )}
      />
      {q.data && (
        <Pagination
          meta={q.data.meta}
          onPageChange={(p) => router.replace(p <= 1 ? "/schemes" : `/schemes?page=${p}`)}
        />
      )}
    </div>
  );
}

export default function SchemesPage() {
  return (
    <Suspense fallback={null}>
      <SchemesContent />
    </Suspense>
  );
}

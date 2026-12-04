"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { StaleIndicator } from "@/components/ui/states";
import { STALE_TIMES, usePagedQuery } from "@/hooks/useApi";
import type { FarmerListItem } from "@/types/domain";

const columns: Column<FarmerListItem>[] = [
  { key: "id", header: "Farmer ID", cell: (f) => <span className="font-mono text-xs">{f.farmer_id}</span> },
  { key: "n", header: "Name", cell: (f) => <span className="font-medium">{f.full_name}</span> },
  { key: "m", header: "Mobile (masked)", cell: (f) => f.mobile },
  { key: "d", header: "District", cell: (f) => f.district_name ?? "—" },
  { key: "v", header: "Village", cell: (f) => f.village },
  { key: "s", header: "Scheme", cell: (f) => f.scheme_name ?? "—" },
  {
    key: "vs",
    header: "Verification",
    cell: (f) => <Badge tone={f.verification_status === "verified" ? "success" : "warning"}>{f.verification_status}</Badge>,
  },
];

function FarmersContent() {
  const router = useRouter();
  const search = useSearchParams();
  const q = search.get("q") ?? "";
  const status = search.get("status") ?? "";
  const page = Math.max(1, Number(search.get("page") ?? "1") || 1);

  function updateQuery(patch: Record<string, string | undefined>) {
    const qs = new URLSearchParams(search.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (!v) qs.delete(k);
      else qs.set(k, v);
    }
    if (!("page" in patch)) qs.delete("page");
    const s = qs.toString();
    router.replace(s ? `/farmers?${s}` : "/farmers");
  }

  const query = usePagedQuery<FarmerListItem>(
    "/farmers",
    { q: q || undefined, status: status || undefined, page, limit: 20 },
    { staleTime: STALE_TIMES.list },
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Farmers"
        description="Search by Farmer ID, name, mobile or email. Opening a profile is recorded in the audit log."
        actions={<StaleIndicator isFetching={query.isFetching} dataUpdatedAt={query.dataUpdatedAt} />}
      />
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-64 flex-1">
          <SearchInput
            label="Search farmers"
            placeholder="Farmer ID, name, mobile or email"
            value={q}
            maxLength={100}
            onChange={(v) => updateQuery({ q: v.trim() || undefined })}
          />
        </div>
        <Select label="Verification status" value={status} onChange={(e) => updateQuery({ status: e.target.value || undefined })}>
          <option value="">All statuses</option>
          <option value="verified">Verified</option>
          <option value="pending">Pending</option>
        </Select>
        {(q || status) && (
          <Button variant="ghost" onClick={() => router.replace("/farmers")}>
            Clear
          </Button>
        )}
      </div>

      <DataTable
        columns={columns}
        rows={query.data?.rows}
        rowKey={(f) => f.id}
        loading={query.isLoading}
        errorObj={query.error}
        onRetry={() => query.refetch()}
        onRowClick={(f) => router.push(`/farmers/${encodeURIComponent(f.farmer_id)}`)}
        emptyTitle="No farmers match your search"
        mobileCard={(f) => (
          <div className="space-y-1.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-muted">{f.farmer_id}</span>
              <Badge tone={f.verification_status === "verified" ? "success" : "warning"}>{f.verification_status}</Badge>
            </div>
            <p className="font-semibold text-ink">{f.full_name}</p>
            <p className="text-xs text-muted">
              {f.mobile} · {f.village} ({f.district_name ?? "—"})
            </p>
            {f.scheme_name && <p className="text-xs text-muted">Scheme: {f.scheme_name}</p>}
          </div>
        )}
      />
      {query.data && <Pagination meta={query.data.meta} onPageChange={(p) => updateQuery({ page: String(p) })} />}
    </div>
  );
}

export default function FarmersPage() {
  return (
    <Suspense fallback={null}>
      <FarmersContent />
    </Suspense>
  );
}

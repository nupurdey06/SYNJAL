"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { Field } from "@/components/ui/Field";
import { fmtNum } from "@/components/ui/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { Select } from "@/components/ui/Select";
import { StatCard } from "@/components/ui/StatCard";
import { EmptyState, ErrorState, StaleIndicator } from "@/components/ui/states";
import { STALE_TIMES, usePagedQuery } from "@/hooks/useApi";
import { useSchemes } from "@/hooks/useSchemes";
import { apiFetch } from "@/lib/api-client";
import { can } from "@/lib/permissions";
import { useAuth } from "@/providers/AuthProvider";
import type { WaterAllocation, WaterAudit } from "@/types/domain";

const toIso = (d: string, end = false) => (d ? `${d}T${end ? "23:59:59" : "00:00:00"}+05:30` : undefined);

function WaterEnergyContent() {
  const router = useRouter();
  const search = useSearchParams();
  const { profile } = useAuth();
  const schemes = useSchemes();

  const schemeId = search.get("schemeId") ?? "";
  const from = search.get("from") ?? "";
  const to = search.get("to") ?? "";
  const page = Math.max(1, Number(search.get("page") ?? "1") || 1);

  function updateQuery(patch: Record<string, string | undefined>) {
    const qs = new URLSearchParams(search.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (!v) qs.delete(k);
      else qs.set(k, v);
    }
    if (!("page" in patch)) qs.delete("page");
    const s = qs.toString();
    router.replace(s ? `/water-energy?${s}` : "/water-energy");
  }

  const audits = usePagedQuery<WaterAudit>(
    "/water-audits",
    { schemeId: schemeId || undefined, page, limit: 20 },
    { staleTime: STALE_TIMES.list },
  );

  const canAllocation = can(profile, "reports:read") && Boolean(schemeId);
  const qsAlloc = new URLSearchParams();
  if (from) qsAlloc.set("from", toIso(from)!);
  if (to) qsAlloc.set("to", toIso(to, true)!);
  const allocPath = `/water-allocation/schemes/${encodeURIComponent(schemeId)}${qsAlloc.toString() ? `?${qsAlloc}` : ""}`;

  const allocation = useQuery({
    queryKey: [allocPath],
    enabled: canAllocation,
    staleTime: STALE_TIMES.dashboard,
    queryFn: async () => (await apiFetch<WaterAllocation>(allocPath)).data,
  });

  const schemeName = (id: string | null) =>
    id ? (schemes.data?.find((s) => s.id === id)?.name ?? id) : "—";

  const columns: Column<WaterAudit>[] = [
    { key: "p", header: "Period", cell: (a) => `${a.period_start} → ${a.period_end}` },
    { key: "s", header: "Scheme", cell: (a) => schemeName(a.scheme_id) },
    { key: "w", header: "Pumped (L)", cell: (a) => fmtNum(a.water_pumped_litres), className: "text-right" },
    { key: "d", header: "Delivered (L)", cell: (a) => fmtNum(a.water_delivered_litres), className: "text-right" },
    { key: "l", header: "Loss (%)", cell: (a) => fmtNum(a.loss_percentage), className: "text-right" },
    { key: "e", header: "Energy (kWh)", cell: (a) => fmtNum(a.energy_consumed_kwh), className: "text-right" },
    { key: "i", header: "kWh / 1000 L", cell: (a) => fmtNum(a.energy_intensity_kwh_per_1000l), className: "text-right" },
    { key: "c", header: "Classification", cell: (a) => <Badge>{a.audit_classification}</Badge> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Water-Energy Audit & Allocation"
        description="Stored water-energy audits and scheme-level approved allocation vs rated nameplate capacity."
        actions={<StaleIndicator isFetching={audits.isFetching || allocation.isFetching} dataUpdatedAt={audits.dataUpdatedAt} />}
      />

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5 text-sm font-medium text-ink">
          Scheme
          <Select label="Scheme" value={schemeId} onChange={(e) => updateQuery({ schemeId: e.target.value || undefined })}>
            <option value="">All schemes</option>
            {schemes.data?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </div>
        {can(profile, "reports:read") && (
          <>
            <Field label="Allocation from" type="date" value={from} onChange={(e) => updateQuery({ from: e.target.value || undefined })} />
            <Field label="Allocation to" type="date" value={to} onChange={(e) => updateQuery({ to: e.target.value || undefined })} />
          </>
        )}
        {(schemeId || from || to) && (
          <Button variant="ghost" onClick={() => router.replace("/water-energy")}>
            Clear
          </Button>
        )}
      </div>

      {can(profile, "reports:read") && (
        <section aria-label="Water allocation vs nameplate capacity" className="space-y-3 rounded-xl border border-line bg-white p-5">
          <div>
            <h2 className="text-sm font-semibold text-ink">Water allocation vs nameplate capacity</h2>
            <p className="mt-0.5 text-xs text-muted">
              Rated discharge × allocated hours, not a measurement. Electricity tickets are excluded.
            </p>
          </div>

          {!schemeId ? (
            <EmptyState
              title="Select a scheme to inspect allocation"
              description="Choose a scheme above to compare approved water allocations against its rated nameplate discharge."
            />
          ) : allocation.error ? (
            <ErrorState error={allocation.error} onRetry={() => allocation.refetch()} />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <StatCard label="Approved water requests" value={fmtNum(allocation.data?.approvedRequests)} loading={allocation.isLoading} />
              <StatCard label="Allocated hours" value={fmtNum(allocation.data?.allocatedHours)} unit="h" loading={allocation.isLoading} />
              <StatCard label="Allocated volume" value={fmtNum(allocation.data?.allocatedVolumeLitres)} unit="L" loading={allocation.isLoading} />
              <StatCard
                label="Nameplate capacity"
                value={fmtNum(allocation.data?.nameplateCapacityLitres)}
                unit={allocation.data?.nameplateCapacityLitres != null ? "L" : undefined}
                hint="Rated discharge × allocated hours"
                loading={allocation.isLoading}
              />
              <StatCard
                label="Share of nameplate"
                value={
                  allocation.data?.allocatedShareOfNameplate == null
                    ? "—"
                    : fmtNum(allocation.data.allocatedShareOfNameplate * 100)
                }
                unit={allocation.data?.allocatedShareOfNameplate != null ? "%" : undefined}
                loading={allocation.isLoading}
              />
            </div>
          )}
        </section>
      )}

      <section aria-label="Stored water-energy audits" className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">Stored water-energy audits</h2>
          <p className="text-xs text-muted">Values are shown as stored; the measurement source of each audit row is not recorded in the current model.</p>
        </div>
        <DataTable
          columns={columns}
          rows={audits.data?.rows}
          rowKey={(a) => a.id}
          loading={audits.isLoading}
          errorObj={audits.error}
          onRetry={() => audits.refetch()}
          emptyTitle="No audit records"
          emptyDescription="No water-energy audits have been stored for this selection."
          mobileCard={(a) => (
            <div className="space-y-1.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-ink">{schemeName(a.scheme_id)}</span>
                <Badge>{a.audit_classification}</Badge>
              </div>
              <p className="text-xs text-muted">{a.period_start} → {a.period_end}</p>
              <p className="text-xs text-muted">
                Pumped {fmtNum(a.water_pumped_litres)} L · Delivered {fmtNum(a.water_delivered_litres)} L · Loss {fmtNum(a.loss_percentage)}%
              </p>
              <p className="text-xs text-muted">
                Energy {fmtNum(a.energy_consumed_kwh)} kWh · {fmtNum(a.energy_intensity_kwh_per_1000l)} kWh / 1000 L
              </p>
            </div>
          )}
        />
        {audits.data && (
          <Pagination
            meta={audits.data.meta}
            onPageChange={(p) => updateQuery({ page: String(p) })}
          />
        )}
      </section>
    </div>
  );
}

export default function WaterEnergyPage() {
  return (
    <Suspense fallback={null}>
      <WaterEnergyContent />
    </Suspense>
  );
}

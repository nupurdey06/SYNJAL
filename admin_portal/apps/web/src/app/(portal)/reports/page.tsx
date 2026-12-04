"use client";

import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { fmtNum } from "@/components/ui/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { Select } from "@/components/ui/Select";
import { StatCard } from "@/components/ui/StatCard";
import { ErrorState, StaleIndicator } from "@/components/ui/states";
import { STALE_TIMES } from "@/hooks/useApi";
import { useSchemes } from "@/hooks/useSchemes";
import { apiFetch } from "@/lib/api-client";
import { DEV_AUTH_BYPASS, DEV_BYPASS_TOKEN } from "@/lib/dev-auth";
import { publicEnv } from "@/lib/env";
import { supabase } from "@/lib/supabase";
import type { ReportSummary } from "@/types/domain";

const toIso = (d: string, end = false) => (d ? `${d}T${end ? "23:59:59" : "00:00:00"}+05:30` : undefined);

function ReportsContent() {
  const router = useRouter();
  const search = useSearchParams();
  const schemes = useSchemes();

  const schemeId = search.get("schemeId") ?? "";
  const from = search.get("from") ?? "";
  const to = search.get("to") ?? "";
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  function updateQuery(patch: Record<string, string | undefined>) {
    const qs = new URLSearchParams(search.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (!v) qs.delete(k);
      else qs.set(k, v);
    }
    const s = qs.toString();
    router.replace(s ? `/reports?${s}` : "/reports");
  }

  const qs = new URLSearchParams();
  if (schemeId) qs.set("schemeId", schemeId);
  if (from) qs.set("from", toIso(from)!);
  if (to) qs.set("to", toIso(to, true)!);
  const suffix = qs.toString() ? `?${qs}` : "";

  const q = useQuery({
    queryKey: ["/reports/summary", suffix],
    staleTime: STALE_TIMES.dashboard,
    queryFn: async () => (await apiFetch<ReportSummary>(`/reports/summary${suffix}`)).data,
  });
  const d = q.data;

  async function exportCsv() {
    setExporting(true);
    setExportError(null);
    try {
      let token = DEV_BYPASS_TOKEN;
      if (!DEV_AUTH_BYPASS) {
        const { data } = await supabase.auth.getSession();
        token = data.session?.access_token ?? "";
      }
      const res = await fetch(`${publicEnv.apiBaseUrl}/reports/requests.csv${suffix}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        throw new Error(res.status === 403 ? "You do not have permission to export CSV reports." : "CSV export failed.");
      }
      const url = URL.createObjectURL(await res.blob());
      const a = Object.assign(document.createElement("a"), { href: url, download: "irrigation-requests.csv" });
      a.click();
      URL.revokeObjectURL(url);
      toast.success("CSV exported (action recorded in audit log).");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Export failed.";
      setExportError(msg);
      toast.error(msg);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        description="Computed from stored requests and audit records in your jurisdiction. Null metrics display as — rather than 0."
        actions={<StaleIndicator isFetching={q.isFetching} dataUpdatedAt={q.dataUpdatedAt} />}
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
        <Field label="From" type="date" value={from} onChange={(e) => updateQuery({ from: e.target.value || undefined })} />
        <Field label="To" type="date" value={to} onChange={(e) => updateQuery({ to: e.target.value || undefined })} />
        {(schemeId || from || to) && (
          <Button variant="ghost" onClick={() => router.replace("/reports")}>
            Clear
          </Button>
        )}
        <Button variant="secondary" disabled={exporting} onClick={exportCsv}>
          <Download size={16} aria-hidden />
          {exporting ? "Exporting…" : "Export requests (CSV)"}
        </Button>
      </div>

      {exportError && (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          {exportError}
        </p>
      )}
      {q.error && <ErrorState error={q.error} onRetry={() => q.refetch()} />}
      {d?.truncated && (
        <p role="status" className="rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-sm text-[#8a5a0b] dark:text-warning">
          Results are limited to the most recent 5,000 requests; narrow the date range for complete totals.
        </p>
      )}

      <section aria-label="Requests" className="space-y-2">
        <h2 className="text-sm font-semibold text-ink">Requests &amp; Tickets</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <StatCard label="Total" value={d ? fmtNum(d.requests.total) : "—"} loading={q.isLoading} />
          <StatCard label="Water requests" value={d?.requests.byCategory ? fmtNum(d.requests.byCategory.water) : "—"} loading={q.isLoading} />
          <StatCard label="Electricity tickets" value={d?.requests.byCategory ? fmtNum(d.requests.byCategory.electricity) : "—"} loading={q.isLoading} />
          <StatCard
            label="Approval rate"
            value={d?.requests.approvalRate == null ? "—" : fmtNum(d.requests.approvalRate * 100)}
            unit={d?.requests.approvalRate != null ? "%" : undefined}
            hint="of decided"
            loading={q.isLoading}
          />
          <StatCard
            label="Avg time to decision"
            value={fmtNum(d?.requests.avgHoursToDecision)}
            unit={d?.requests.avgHoursToDecision != null ? "h" : undefined}
            loading={q.isLoading}
          />
          <StatCard label="Escalated" value={d ? fmtNum(d.requests.escalated) : "—"} loading={q.isLoading} />
        </div>
      </section>

      <section aria-label="Allocation" className="space-y-2">
        <h2 className="text-sm font-semibold text-ink">Approved water allocation</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard label="Approved water requests" value={d ? fmtNum(d.allocation.approvedRequests) : "—"} loading={q.isLoading} />
          <StatCard label="Allocated hours" value={d ? fmtNum(d.allocation.allocatedHours) : "—"} unit="h" loading={q.isLoading} />
          <StatCard label="Allocated volume" value={d ? fmtNum(d.allocation.allocatedVolumeLitres) : "—"} unit="L" loading={q.isLoading} />
        </div>
      </section>

      <section aria-label="Water and energy" className="space-y-2">
        <h2 className="text-sm font-semibold text-ink">Water &amp; energy (valid stored audits)</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <StatCard label="Water pumped" value={d ? fmtNum(d.waterEnergy.waterPumpedLitres) : "—"} unit="L" loading={q.isLoading} />
          <StatCard label="Water delivered" value={d ? fmtNum(d.waterEnergy.waterDeliveredLitres) : "—"} unit="L" loading={q.isLoading} />
          <StatCard label="Energy consumed" value={d ? fmtNum(d.waterEnergy.energyKwh) : "—"} unit="kWh" loading={q.isLoading} />
          <StatCard
            label="Loss"
            value={fmtNum(d?.waterEnergy.lossPercent)}
            unit={d?.waterEnergy.lossPercent != null ? "%" : undefined}
            hint={d ? `${d.waterEnergy.audits} audit(s)` : undefined}
            loading={q.isLoading}
          />
          <StatCard
            label="Energy intensity"
            value={fmtNum(d?.waterEnergy.energyIntensityKwhPer1000L)}
            unit={d?.waterEnergy.energyIntensityKwhPer1000L != null ? "kWh / 1000 L" : undefined}
            loading={q.isLoading}
          />
          <StatCard
            label="Audits excluded"
            value={d ? fmtNum(d.waterEnergy.skippedInvalidAudits) : "—"}
            hint="zero or inconsistent data"
            loading={q.isLoading}
          />
        </div>
      </section>
    </div>
  );
}

export default function ReportsPage() {
  return (
    <Suspense fallback={null}>
      <ReportsContent />
    </Suspense>
  );
}

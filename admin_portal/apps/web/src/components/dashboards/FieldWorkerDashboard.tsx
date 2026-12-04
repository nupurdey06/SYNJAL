"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { isTicket } from "@/components/requests/category";
import { stageLabel, stageOf, stageTone } from "@/components/requests/workflow";
import { Badge } from "@/components/ui/Badge";
import { type Column } from "@/components/ui/DataTable";
import { DateText } from "@/components/ui/DateText";
import { fmtNum } from "@/components/ui/format";
import { StatCard } from "@/components/ui/StatCard";
import { StaleIndicator } from "@/components/ui/states";
import { STALE_TIMES, usePagedQuery } from "@/hooks/useApi";
import { can } from "@/lib/permissions";
import { useAuth } from "@/providers/AuthProvider";
import type { IrrigationRequest } from "@/types/domain";
import { KpiGrid, NotAvailableCard, RecentTable } from "./shared";

/**
 * Focused workspace for contractor and operator roles.
 * These roles have no scheme-level data access; they only see requests assigned to them by name/sector.
 */
export function FieldWorkerDashboard({ role }: { role: string }) {
  const router = useRouter();
  const { profile } = useAuth();
  const canRead = can(profile, "requests:read");

  const assigned = usePagedQuery<IrrigationRequest>(
    "/irrigation-requests",
    { page: 1, limit: 20 },
    { enabled: canRead, staleTime: STALE_TIMES.list },
  );

  const rows = assigned.data?.rows ?? [];
  const actionable = rows.filter((r) => stageOf(r) === "sector_assigned").length;
  const waitingVerify = rows.filter((r) => stageOf(r) === "work_done").length;
  const resolved = rows.filter((r) => stageOf(r) === "resolved").length;

  const cols: Column<IrrigationRequest>[] = [
    { key: "id", header: "ID", cell: (r) => <span className="font-mono text-xs">{r.id}</span> },
    { key: "k", header: "Type", cell: (r) => <Badge tone={isTicket(r) ? "info" : "neutral"}>{isTicket(r) ? "Electricity ticket" : "Water request"}</Badge> },
    { key: "c", header: "Crop / Subject", cell: (r) => r.crop_name },
    { key: "d", header: "Detail", cell: (r) => (isTicket(r) ? r.crop_stage : `${fmtNum(r.allocated_hours ?? r.requested_hours)} h`) },
    { key: "w", header: "Stage", cell: (r) => <Badge tone={stageTone(stageOf(r))}>{stageLabel(stageOf(r))}</Badge> },
    { key: "t", header: "Submitted", cell: (r) => <DateText iso={r.submitted_at} /> },
    {
      key: "a",
      header: "Action",
      cell: (r) => (
        <Link
          href={`/irrigation-requests/${encodeURIComponent(r.id)}`}
          className="text-xs font-semibold text-brand hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          {stageOf(r) === "sector_assigned" ? "Open & complete →" : "View detail →"}
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">
          My assigned work ({role === "operator" ? "Pump Operator" : "Contractor"}). Only items handed to you by a District Magistrate appear here.
        </p>
        <StaleIndicator isFetching={assigned.isFetching} dataUpdatedAt={assigned.dataUpdatedAt} />
      </div>

      <KpiGrid label="My assigned work summary" columns={3}>
        <StatCard label="Pending completion" value={fmtNum(actionable)} hint="Ready for you to mark complete" loading={assigned.isLoading} />
        <StatCard label="Awaiting DM verification" value={fmtNum(waitingVerify)} loading={assigned.isLoading} />
        <StatCard label="Resolved" value={fmtNum(resolved)} loading={assigned.isLoading} />
      </KpiGrid>

      <RecentTable
        title="My assigned work"
        description="Open an item at the Sector assigned stage to submit your completion report."
        viewAllHref="/irrigation-requests"
        columns={cols}
        rows={rows}
        rowKey={(r) => r.id}
        loading={assigned.isLoading}
        error={assigned.error}
        onRetry={() => assigned.refetch()}
        onRowClick={(r) => router.push(`/irrigation-requests/${encodeURIComponent(r.id)}`)}
        emptyTitle="No assigned work right now"
        emptyDescription="When a District Magistrate assigns a water request or electricity ticket to you, it will appear here."
      />

      <section aria-label="Not yet available" className="grid gap-3 md:grid-cols-2">
        <NotAvailableCard
          title="Work orders and repair schedules"
          reason="No standalone work-order or scheme-assignment table exists in the backend yet."
        />
        <NotAvailableCard
          title="Pump faults and maintenance logs"
          reason="Pump fault reporting and maintenance history tables are not yet implemented in the API."
        />
      </section>
    </div>
  );
}

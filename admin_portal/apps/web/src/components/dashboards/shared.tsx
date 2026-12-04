"use client";

import { Info } from "lucide-react";
import Link from "next/link";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { roleLabel } from "@/lib/permissions";

export function DashboardHeader({ role, jurisdiction, preview }: { role: string; jurisdiction: string; preview?: boolean }) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold text-navy">{roleLabel(role)} dashboard</h1>
        <span className="rounded-full bg-mint px-3 py-0.5 text-xs font-medium text-forest">{jurisdiction}</span>
      </div>
      {preview && (
        <p role="status" className="mt-2 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-xs font-medium text-[#8a5a0b] dark:text-warning">
          Preview as Super Admin: this shows the layout of the {roleLabel(role)} dashboard using your own (all-district) access. It is not a view of any user&apos;s account.
        </p>
      )}
    </div>
  );
}

export function KpiGrid({ label, children, columns = 4 }: { label: string; children: React.ReactNode; columns?: 3 | 4 | 5 }) {
  const cols =
    columns === 5
      ? "sm:grid-cols-2 xl:grid-cols-5"
      : columns === 3
        ? "sm:grid-cols-3"
        : "sm:grid-cols-2 xl:grid-cols-4";
  return (
    <section aria-label={label} className={`grid gap-4 ${cols}`}>
      {children}
    </section>
  );
}

interface ChartCardProps {
  title: string;
  description?: string;
  badge?: React.ReactNode;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  empty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  children: React.ReactNode;
}

export function ChartCard({
  title,
  description,
  badge,
  loading,
  error,
  onRetry,
  empty,
  emptyTitle = "No chart data",
  emptyDescription,
  children,
}: ChartCardProps) {
  return (
    <section className="rounded-xl border border-line bg-white p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
        </div>
        {badge}
      </div>
      {error ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : loading ? (
        <Skeleton className="h-72 w-full" />
      ) : empty ? (
        <EmptyState title={emptyTitle} description={emptyDescription} />
      ) : (
        children
      )}
    </section>
  );
}

interface RecentTableProps<T> {
  title: string;
  description?: string;
  viewAllHref?: string;
  viewAllLabel?: string;
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  onRowClick?: (row: T) => void;
}

export function RecentTable<T>({
  title,
  description,
  viewAllHref,
  viewAllLabel = "View all →",
  columns,
  rows,
  rowKey,
  loading,
  error,
  onRetry,
  emptyTitle = "No records found",
  emptyDescription,
  onRowClick,
}: RecentTableProps<T>) {
  return (
    <section className="space-y-2.5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          {description && <p className="text-xs text-muted">{description}</p>}
        </div>
        {viewAllHref && (
          <Link href={viewAllHref} className="text-xs font-medium text-brand hover:underline">
            {viewAllLabel}
          </Link>
        )}
      </div>
      {error ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={rowKey}
          loading={loading}
          emptyTitle={emptyTitle}
          emptyDescription={emptyDescription}
          onRowClick={onRowClick}
        />
      )}
    </section>
  );
}

/** For widgets whose data model does not exist yet. Never shows invented numbers. */
export function NotAvailableCard({ title, reason }: { title: string; reason: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-line bg-surface px-3.5 py-3 text-xs">
      <Info size={15} className="mt-0.5 shrink-0 text-muted" aria-hidden />
      <p className="text-muted">
        <span className="font-semibold text-ink">{title}:</span> {reason}
      </p>
    </div>
  );
}

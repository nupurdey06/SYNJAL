import { cn } from "@/lib/cn";
import { EmptyState, ErrorState } from "./states";
import { Skeleton } from "./Skeleton";

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => React.ReactNode;
  className?: string;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  errorObj?: unknown;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  onRowClick?: (row: T) => void;
  mobileCard?: (row: T) => React.ReactNode;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  error,
  errorObj,
  onRetry,
  emptyTitle = "No records found",
  emptyDescription,
  onRowClick,
  mobileCard,
}: DataTableProps<T>) {
  if (error || errorObj) return <ErrorState message={error ?? undefined} error={errorObj} onRetry={onRetry} />;
  if (!loading && rows?.length === 0) return <EmptyState title={emptyTitle} description={emptyDescription} />;

  return (
    <>
      {mobileCard && (
        <div className="space-y-3 md:hidden">
          {loading
            ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24 w-full rounded-xl" />)
            : rows?.map((row) => (
                <div
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  onKeyDown={
                    onRowClick
                      ? (e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onRowClick(row);
                          }
                        }
                      : undefined
                  }
                  role={onRowClick ? "button" : undefined}
                  tabIndex={onRowClick ? 0 : undefined}
                  className={cn(
                    "rounded-xl border border-line bg-white p-4",
                    onRowClick && "cursor-pointer transition hover:border-brand/50 hover:bg-mint/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand",
                  )}
                >
                  {mobileCard(row)}
                </div>
              ))}
        </div>
      )}

      <div className={cn("max-h-[70vh] overflow-auto rounded-xl border border-line bg-white", mobileCard && "hidden md:block")}>
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 z-10 border-b border-line bg-surface text-xs uppercase tracking-wide text-muted">
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={cn("px-4 py-3 font-medium", c.className)}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {loading
              ? Array.from({ length: 5 }, (_, i) => (
                  <tr key={i}>
                    {columns.map((c) => (
                      <td key={c.key} className="px-4 py-3">
                        <Skeleton className="h-4 w-full" />
                      </td>
                    ))}
                  </tr>
                ))
              : rows?.map((row) => (
                  <tr
                    key={rowKey(row)}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    onKeyDown={
                      onRowClick
                        ? (e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              onRowClick(row);
                            }
                          }
                        : undefined
                    }
                    tabIndex={onRowClick ? 0 : undefined}
                    className={cn(
                      onRowClick && "cursor-pointer hover:bg-mint/40 focus:outline-none focus-visible:bg-mint/50",
                    )}
                  >
                    {columns.map((c) => (
                      <td key={c.key} className={cn("px-4 py-3 text-ink", c.className)}>
                        {c.cell(row)}
                      </td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

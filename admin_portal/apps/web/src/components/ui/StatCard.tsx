import { Skeleton } from "./Skeleton";

interface StatCardProps {
  label: string;
  value?: string | number;
  unit?: string;
  hint?: string;
  loading?: boolean;
}

export function StatCard({ label, value, unit, hint, loading }: StatCardProps) {
  return (
    <div className="rounded-xl border border-line bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      {loading ? (
        <Skeleton className="mt-2 h-7 w-20" />
      ) : (
        <p className="mt-1 text-2xl font-semibold text-navy">
          {value ?? "—"}
          {unit && value !== undefined && <span className="ml-1 text-sm font-normal text-muted">{unit}</span>}
        </p>
      )}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

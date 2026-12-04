import { fmtDate, fmtRelative } from "./format";

export function DateText({ iso, className }: { iso: string | null | undefined; className?: string }) {
  if (!iso) return <span className={className}>—</span>;
  const rel = fmtRelative(iso);
  return (
    <time dateTime={iso} title={rel ? `${fmtDate(iso)} IST (${rel})` : undefined} className={className}>
      {fmtDate(iso)}
    </time>
  );
}

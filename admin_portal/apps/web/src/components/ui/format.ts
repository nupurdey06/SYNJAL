const nf = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

export const fmtNum = (n: number | null | undefined): string =>
  n === null || n === undefined || Number.isNaN(n) ? "—" : nf.format(n);

const istFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** Formats an ISO timestamp in IST as `DD MMM YYYY, HH:mm`. */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const parts = istFormatter.formatToParts(d);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("day")} ${get("month")} ${get("year")}, ${get("hour")}:${get("minute")}`;
}

/** Human-readable relative time for hover tooltips (e.g. "3 hours ago", "in 2 hours"). */
export function fmtRelative(iso: string | null | undefined, nowMs = Date.now()): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "";
  const diffMin = Math.round((ts - nowMs) / 60_000);
  const absMin = Math.abs(diffMin);
  if (absMin < 1) return "just now";
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (absMin < 60) return rtf.format(diffMin, "minute");
  const diffHr = Math.round(diffMin / 60);
  if (Math.abs(diffHr) < 48) return rtf.format(diffHr, "hour");
  return rtf.format(Math.round(diffHr / 24), "day");
}

/** Formats an SLA deadline relative to `nowMs` (e.g. "Due in 2h 15m" or "Overdue by 1h 20m"). */
export function fmtSlaCountdown(dueIso: string | null | undefined, nowMs = Date.now()): { text: string; overdue: boolean } | null {
  if (!dueIso) return null;
  const ts = Date.parse(dueIso);
  if (Number.isNaN(ts)) return null;
  const diffMin = Math.round((ts - nowMs) / 60_000);
  const overdue = diffMin <= 0;
  const abs = Math.abs(diffMin);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  const span = h > 0 ? `${h}h ${m}m` : `${m}m`;
  return { text: overdue ? `Overdue by ${span}` : `Due in ${span}`, overdue };
}

import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/cn";

export type Tone = "success" | "warning" | "danger" | "info" | "neutral";

const tones: Record<Tone, string> = {
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-[#8a5a0b] dark:text-warning",
  danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
  neutral: "bg-mint/60 text-muted",
};

/** Status is always icon/text plus colour, never colour alone. */
export function Badge({ tone = "neutral", icon: Icon, children }: { tone?: Tone; icon?: LucideIcon; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium", tones[tone])}>
      {Icon && <Icon size={12} aria-hidden />}
      {children}
    </span>
  );
}

export type DataOrigin = "MEASURED" | "CALCULATED" | "ESTIMATED" | "SIMULATED";

const originTone: Record<DataOrigin, Tone> = { MEASURED: "success", CALCULATED: "info", ESTIMATED: "warning", SIMULATED: "danger" };

/** Distinguishes sensor values from derived or simulated ones (required by the water-audit rules). */
export function DataOriginBadge({ origin }: { origin: DataOrigin }) {
  return <Badge tone={originTone[origin]}>{origin.charAt(0) + origin.slice(1).toLowerCase()}</Badge>;
}

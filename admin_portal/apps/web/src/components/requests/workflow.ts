import type { Tone } from "@/components/ui/Badge";
import { fmtSlaCountdown } from "@/components/ui/format";
import { can } from "@/lib/permissions";
import type { IrrigationRequest, Profile } from "@/types/domain";

export const STAGES = [
  { key: "new", label: "Submitted" },
  { key: "assigned_to_dm", label: "With District Magistrate" },
  { key: "dm_approved", label: "Approved" },
  { key: "sector_assigned", label: "Sector assigned" },
  { key: "work_done", label: "Work done" },
  { key: "resolved", label: "Resolved" },
] as const;

export const stageOf = (r: { workflow_stage?: string | null }) => r.workflow_stage ?? "new";

export const stageLabel = (key: string) => (key === "rejected" ? "Rejected" : (STAGES.find((s) => s.key === key)?.label ?? key));

const STAGE_TONES: Record<string, Tone> = {
  new: "neutral",
  assigned_to_dm: "info",
  dm_approved: "success",
  rejected: "danger",
  sector_assigned: "info",
  work_done: "warning",
  resolved: "success",
};

export const stageTone = (stage: string): Tone => STAGE_TONES[stage] ?? "neutral";

const STATUS_TONES: Record<string, Tone> = {
  submitted: "neutral",
  under_review: "info",
  approved: "success",
  rejected: "danger",
  scheduled: "info",
  fulfilled: "success",
};

export const statusTone = (status: string): Tone => STATUS_TONES[status] ?? "neutral";

export const SECTORS = [
  ["municipality", "Municipality"],
  ["contractor", "Contractor"],
  ["officer", "Officer"],
  ["electricity_officer", "Electricity Officer"],
  ["operator", "Operator"],
] as const;

export interface AllowedActions {
  isAssignedDm: boolean;
  canAssignDm: boolean;
  canDecide: boolean;
  canAssignSector: boolean;
  canCompleteWork: boolean;
  canVerify: boolean;
  canSendBack: boolean;
}

const OPEN_STATUSES = new Set(["submitted", "under_review"]);

/**
 * Pure UX-gating helper mapping user profile + request state -> allowed UI actions.
 * The API and database independently enforce every rule.
 */
export function allowedActionsFor(
  profile: Profile | null,
  request: Pick<
    IrrigationRequest,
    "status" | "workflow_stage" | "assigned_dm_id" | "assigned_officer_id" | "sector_role"
  >,
): AllowedActions {
  const stage = stageOf(request);
  const open = OPEN_STATUSES.has(request.status);
  const isAssignedDm = Boolean(profile && profile.role === "district_magistrate" && request.assigned_dm_id === profile.id);
  const canActAsDm = Boolean(profile && (profile.role === "super_admin" || isAssignedDm));

  const canAssignDm = can(profile, "requests:assign") && open && (stage === "new" || stage === "assigned_to_dm");
  const canDecide = can(profile, "requests:review") && open && stage === "assigned_to_dm" && canActAsDm;
  const canAssignSector =
    can(profile, "requests:review") && (stage === "dm_approved" || stage === "sector_assigned") && canActAsDm;
  const canCompleteWork =
    can(profile, "requests:execute") &&
    stage === "sector_assigned" &&
    Boolean(
      profile &&
        (request.assigned_officer_id ? request.assigned_officer_id === profile.id : profile.role === request.sector_role),
    );
  const canVerify = can(profile, "requests:review") && stage === "work_done" && canActAsDm;
  const canSendBack = canVerify;

  return {
    isAssignedDm,
    canAssignDm,
    canDecide,
    canAssignSector,
    canCompleteWork,
    canVerify,
    canSendBack,
  };
}

const L1_MS = 5 * 3_600_000;
const L2_MS = 48 * 3_600_000;

export interface SlaStatus {
  l1: { text: string; overdue: boolean } | null;
  l2: { text: string; overdue: boolean } | null;
}

/**
 * Computes L1 (5 h) and L2 (48 h) SLA countdowns for open requests using stored SLA due timestamps
 * when present, or the standard 5 h / 48 h offset from submitted_at.
 */
export function slaStatusFor(
  request: Pick<IrrigationRequest, "status" | "submitted_at" | "sla_l1_due_at" | "sla_l2_due_at">,
  nowMs = Date.now(),
): SlaStatus {
  if (!OPEN_STATUSES.has(request.status)) return { l1: null, l2: null };
  const subMs = request.submitted_at ? Date.parse(request.submitted_at) : Number.NaN;
  const l1Iso = request.sla_l1_due_at ?? (Number.isFinite(subMs) ? new Date(subMs + L1_MS).toISOString() : null);
  const l2Iso = request.sla_l2_due_at ?? (Number.isFinite(subMs) ? new Date(subMs + L2_MS).toISOString() : null);
  return {
    l1: fmtSlaCountdown(l1Iso, nowMs),
    l2: fmtSlaCountdown(l2Iso, nowMs),
  };
}

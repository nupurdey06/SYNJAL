export interface PlanPump { id: string; name: string; flow_rate_lps: number }
export interface PlanRequest { id: string; farmer_name: string; urgency: string; submitted_at: string | null; allocated_hours: number; allocated_volume_litres: number | null }
export interface Slot { requestId: string; pumpId: string; startMinute: number; endMinute: number }
export interface Plan { slots: Slot[]; unscheduled: { requestId: string; reason: 'NO_PUMP_AVAILABLE' | 'EXCEEDS_DAY_WINDOW' | 'INVALID_HOURS' }[] }

const URGENCY_RANK: Record<string, number> = { critical: 0, urgent: 1, routine: 2 }  // the farmer app's check constraint allows exactly these;
const rank = (u: string) => URGENCY_RANK[u.toLowerCase()] ?? 4;

/**
 * Deterministic first-fit plan: approved requests ordered by urgency then submission time, each placed on the pump that
 * frees up earliest, back to back inside [dayStart, dayEnd] (minutes from midnight). Pure function: no I/O, no randomness.
 * It schedules the hours a human approved; it never changes the allocation and makes no efficiency or energy-saving claim.
 */
export function buildPlan(pumps: PlanPump[], requests: PlanRequest[], dayStartMinute = 6 * 60, dayEndMinute = 22 * 60): Plan {
  const free = new Map(pumps.map((p) => [p.id, dayStartMinute]));
  const plan: Plan = { slots: [], unscheduled: [] };
  const ordered = [...requests].sort((a, b) => rank(a.urgency) - rank(b.urgency) || String(a.submitted_at).localeCompare(String(b.submitted_at)) || a.id.localeCompare(b.id));

  for (const r of ordered) {
    const minutes = Math.round(r.allocated_hours * 60);
    if (!(minutes > 0)) { plan.unscheduled.push({ requestId: r.id, reason: 'INVALID_HOURS' }); continue; }
    if (pumps.length === 0) { plan.unscheduled.push({ requestId: r.id, reason: 'NO_PUMP_AVAILABLE' }); continue; }
    const [pumpId, start] = [...free.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))[0]!;
    if (start + minutes > dayEndMinute) { plan.unscheduled.push({ requestId: r.id, reason: 'EXCEEDS_DAY_WINDOW' }); continue; }
    plan.slots.push({ requestId: r.id, pumpId, startMinute: start, endMinute: start + minutes });
    free.set(pumpId, start + minutes);
  }
  return plan;
}

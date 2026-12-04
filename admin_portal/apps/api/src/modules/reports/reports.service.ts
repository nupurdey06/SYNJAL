import { energyIntensity, lossPercent, round } from '../../common/metrics.js';
import { supabaseAdmin } from '../../lib/supabase.js';
import { auditLogsRepository } from '../audit-logs/audit-logs.repository.js';
import type { AuthContext } from '../auth/auth.types.js';
import { requestScope, type RequestScope } from '../irrigation-requests/visibility.js';
import { schemesRepository } from '../schemes/schemes.repository.js';

const CAP = 5000;
interface Filters { from?: string; to?: string; schemeId?: string }
type Req = { id: string; farmer_name: string; scheme_id: string | null; crop_name: string; status: string; urgency: string; submitted_at: string | null; reviewed_at: string | null; allocated_hours: number | null; allocated_volume_litres: number | null; decision_reason: string | null; escalation_level: number | null; request_category: string | null; appeal_details: string | null };

async function scopedSchemeIds(ctx: AuthContext, f: Filters): Promise<string[] | null | 'NONE'> {
  const ids = await schemesRepository.idsInDistrict(ctx.districtId);
  if (ids && (ids.length === 0 || (f.schemeId && !ids.includes(f.schemeId)))) return 'NONE';
  return f.schemeId ? [f.schemeId] : ids;
}

async function fetchRequests(schemeIds: string[] | null, f: Filters, scope: RequestScope) {
  let q = supabaseAdmin.from('irrigation_requests').select('id, farmer_name, scheme_id, crop_name, status, urgency, submitted_at, reviewed_at, allocated_hours, allocated_volume_litres, decision_reason, escalation_level, request_category, appeal_details');
  if (schemeIds) q = q.in('scheme_id', schemeIds);
  if (scope.assignedDmId) q = q.or(`assigned_dm_id.eq.${scope.assignedDmId},escalation_level.gt.0`);
  if (scope.sectorRole) q = q.or(`assigned_officer_id.eq.${scope.officerId},and(assigned_officer_id.is.null,sector_role.eq.${scope.sectorRole})`).in('workflow_stage', ['sector_assigned', 'work_done', 'resolved']);
  if (f.from) q = q.gte('submitted_at', f.from);
  if (f.to) q = q.lte('submitted_at', f.to);
  const { data, error } = await q.order('submitted_at', { ascending: false }).limit(CAP + 1);
  if (error) throw error;
  const rows = (data ?? []) as Req[];
  return { rows: rows.slice(0, CAP), truncated: rows.length > CAP };
}

/** Spreadsheet formula injection guard: cells starting with = + - @ are prefixed with a quote. */
const cell = (v: unknown) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const reportsService = {
  async summary(ctx: AuthContext, f: Filters) {
    const ids = await scopedSchemeIds(ctx, f);
    const empty = { requests: { total: 0, byStatus: {}, decided: 0, approvalRate: null, avgHoursToDecision: null, escalated: 0 }, allocation: { approvedRequests: 0, allocatedHours: 0, allocatedVolumeLitres: 0 }, waterEnergy: { audits: 0, waterPumpedLitres: 0, waterDeliveredLitres: 0, energyKwh: 0, energyIntensityKwhPer1000L: null, lossPercent: null, skippedInvalidAudits: 0 }, truncated: false };
    if (ids === 'NONE') return { ...empty, basis: 'STORED_RECORDS' };

    const { rows, truncated } = await fetchRequests(ids, f, requestScope(ctx));
    const byStatus: Record<string, number> = {};
    for (const r of rows) byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
    const approved = rows.filter((r) => r.status === 'approved' && r.request_category !== 'electricity');
    const byCategory = { water: rows.filter((r) => r.request_category !== 'electricity').length, electricity: rows.filter((r) => r.request_category === 'electricity').length };
    const decided = rows.filter((r) => r.status === 'approved' || r.status === 'rejected');
    const times = decided.filter((r) => r.submitted_at && r.reviewed_at).map((r) => (Date.parse(r.reviewed_at!) - Date.parse(r.submitted_at!)) / 3_600_000).filter((h) => h >= 0);

    let aq = supabaseAdmin.from('water_energy_audits').select('water_pumped_litres, water_delivered_litres, energy_consumed_kwh').limit(CAP);
    if (ids) aq = aq.in('scheme_id', ids);
    if (f.from) aq = aq.gte('period_end', f.from);
    if (f.to) aq = aq.lte('period_start', f.to);
    const { data: audits, error } = await aq;
    if (error) throw error;
    // Only audits whose own loss % is computable contribute; the aggregate is recomputed from sums, never averaged from percentages.
    const valid = ((audits ?? []) as { water_pumped_litres: number; water_delivered_litres: number; energy_consumed_kwh: number }[]).map((a) => ({ p: Number(a.water_pumped_litres), d: Number(a.water_delivered_litres), e: Number(a.energy_consumed_kwh) }))
      .filter((a) => lossPercent(a.p, a.d) !== null && energyIntensity(a.e, a.p) !== null);
    const pumped = valid.reduce((s, a) => s + a.p, 0), delivered = valid.reduce((s, a) => s + a.d, 0), kwh = valid.reduce((s, a) => s + a.e, 0);

    return {
      basis: 'STORED_RECORDS', truncated,
      requests: { total: rows.length, byCategory, byStatus, decided: decided.length, approvalRate: decided.length ? round(rows.filter((r) => r.status === 'approved').length / decided.length, 4) : null, avgHoursToDecision: times.length ? round(times.reduce((s, h) => s + h, 0) / times.length) : null, escalated: rows.filter((r) => (r.escalation_level ?? 0) > 0).length },
      allocation: { approvedRequests: approved.length, allocatedHours: approved.reduce((s, r) => s + Number(r.allocated_hours ?? 0), 0), allocatedVolumeLitres: approved.reduce((s, r) => s + Number(r.allocated_volume_litres ?? 0), 0) },
      waterEnergy: { audits: valid.length, waterPumpedLitres: pumped, waterDeliveredLitres: delivered, energyKwh: kwh, energyIntensityKwhPer1000L: round(energyIntensity(kwh, pumped)), lossPercent: round(lossPercent(pumped, delivered)), skippedInvalidAudits: (audits ?? []).length - valid.length },
    };
  },

  /** CSV of requests in scope. The export itself is audited. */
  async requestsCsv(ctx: AuthContext, f: Filters, meta: { correlationId: string }) {
    const ids = await scopedSchemeIds(ctx, f);
    const { rows, truncated } = ids === 'NONE' ? { rows: [] as Req[], truncated: false } : await fetchRequests(ids, f, requestScope(ctx));
    const head = ['request_id', 'farmer_name', 'scheme_id', 'crop', 'status', 'urgency', 'submitted_at', 'reviewed_at', 'allocated_hours', 'allocated_volume_litres', 'decision_reason', 'escalation_level', 'category', 'appeal_details'];
    const lines = [head.join(','), ...rows.map((r) => [r.id, r.farmer_name, r.scheme_id, r.crop_name, r.status, r.urgency, r.submitted_at, r.reviewed_at, r.allocated_hours, r.allocated_volume_litres, r.decision_reason, r.escalation_level, r.request_category ?? 'water', r.appeal_details].map(cell).join(','))];
    if (!ctx.devBypass) await auditLogsRepository.append({ actorUserId: ctx.profileId, actorRole: ctx.role, actorName: ctx.fullName, action: 'REPORT_EXPORTED', targetEntity: 'report', targetId: 'requests.csv', districtId: ctx.districtId, details: { rows: rows.length, truncated, correlationId: meta.correlationId } });
    return lines.join('\n') + '\n';
  },
};

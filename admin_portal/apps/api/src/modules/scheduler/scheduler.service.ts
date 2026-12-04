import { randomUUID } from 'node:crypto';
import { AppError } from '../../common/errors/app-error.js';
import { canAccessDistrict } from '../../common/auth/guards.js';
import { supabaseAdmin } from '../../lib/supabase.js';
import { auditLogsRepository } from '../audit-logs/audit-logs.repository.js';
import type { AuthContext } from '../auth/auth.types.js';
import { schemesRepository } from '../schemes/schemes.repository.js';
import { buildPlan, type PlanRequest } from './planner.js';

/** Pump statuses that mean the pump cannot run. Other values are treated as available. (Live status vocabulary is unverified.) */
const UNAVAILABLE = ['fault', 'faulted', 'maintenance', 'offline', 'stopped_fault'];

async function load(ctx: AuthContext, schemeId: string) {
  const scheme = await schemesRepository.findById(schemeId);
  if (!scheme || !canAccessDistrict(ctx, scheme.district_id)) throw AppError.notFound('Scheme not found');
  const [{ data: pumps, error: e1 }, { data: reqs, error: e2 }] = await Promise.all([
    supabaseAdmin.from('pumps').select('id, name, flow_rate_lps, status').eq('scheme_id', schemeId),
    supabaseAdmin.from('irrigation_requests').select('id, farmer_name, urgency, submitted_at, allocated_hours, allocated_volume_litres, request_category').eq('scheme_id', schemeId).eq('status', 'approved').limit(500),
  ]);
  if (e1) throw e1;
  if (e2) throw e2;
  const usable = ((pumps ?? []) as { id: string; name: string; flow_rate_lps: number; status: string }[]).filter((p) => !UNAVAILABLE.includes(String(p.status).toLowerCase()));
  const approved = ((reqs ?? []) as (Omit<PlanRequest, 'allocated_hours'> & { allocated_hours: number | null; request_category?: string | null })[]).filter((r) => r.request_category !== 'electricity').map((r) => ({ ...r, allocated_hours: Number(r.allocated_hours ?? 0) }));
  return { scheme, pumps: usable, approved };
}

export const schedulerService = {
  /** Proposal only: computed on the server from stored approvals, never persisted by this call. */
  async propose(ctx: AuthContext, schemeId: string, date: string) {
    const { pumps, approved } = await load(ctx, schemeId);
    return { schemeId, date, basis: 'PROPOSED_FROM_APPROVED_REQUESTS', pumps: pumps.map(({ id, name }) => ({ id, name })), requests: approved.length, ...buildPlan(pumps, approved) };
  },

  /** Recomputes on the server (the client never supplies slots), then stores. Re-saving a day replaces nothing: unique (scheme, date, request). */
  async save(ctx: AuthContext, schemeId: string, date: string, meta: { correlationId: string; ip?: string }) {
    if (ctx.devBypass) throw AppError.forbidden('Disabled for the development bypass user', 'DEV_BYPASS_READ_ONLY');
    const proposal = await this.propose(ctx, schemeId, date);
    if (proposal.slots.length === 0) throw AppError.conflict('There is nothing to schedule for this scheme', 'NOTHING_TO_SCHEDULE');
    const rows = proposal.slots.map((s) => ({ id: randomUUID(), scheme_id: schemeId, schedule_date: date, request_id: s.requestId, pump_id: s.pumpId, start_minute: s.startMinute, end_minute: s.endMinute, created_by: ctx.profileId }));
    const { error } = await supabaseAdmin.from('scheduled_pump_slots').insert(rows);
    if (error) {
      if (error.code === '23505') throw AppError.conflict('A schedule already exists for some of these requests on this date', 'ALREADY_SCHEDULED');
      throw error;
    }
    await auditLogsRepository.append({ actorUserId: ctx.profileId, actorRole: ctx.role, actorName: ctx.fullName, action: 'SCHEDULE_SAVED', targetEntity: 'scheme', targetId: schemeId, districtId: ctx.districtId, details: { date, slots: rows.length, correlationId: meta.correlationId } });
    return { saved: rows.length, unscheduled: proposal.unscheduled };
  },

  async list(ctx: AuthContext, schemeId: string, date: string) {
    const scheme = await schemesRepository.findById(schemeId);
    if (!scheme || !canAccessDistrict(ctx, scheme.district_id)) throw AppError.notFound('Scheme not found');
    const { data, error } = await supabaseAdmin.from('scheduled_pump_slots').select('id, request_id, pump_id, start_minute, end_minute').eq('scheme_id', schemeId).eq('schedule_date', date);
    if (error) throw error;
    return data ?? [];
  },
};

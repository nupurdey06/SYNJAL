import { rangeFor, toMeta } from '../../common/http/pagination.js';
import { env } from '../../config/env.js';
import { auditLogsRepository } from '../audit-logs/audit-logs.repository.js';
import type { AuthContext } from '../auth/auth.types.js';
import { emailService, templates } from '../email/email.service.js';
import { schemesRepository } from '../schemes/schemes.repository.js';
import { escalationRepository } from './escalation.repository.js';

const MIN = 60_000;
/** L1 (default 5 h) -> District Magistrate. L2 (default 48 h) -> District Magistrate and Super Admin. */
const TARGET_ROLES: Record<1 | 2, string[]> = { 1: ['district_magistrate'], 2: ['district_magistrate', 'super_admin'] };

export const escalationService = {
  /**
   * One worker pass. Safe to run repeatedly or concurrently: the database function records each (request, level)
   * once, so only the pass that creates the row sends notifications. A request that skipped L1 gets both levels.
   */
  async runOnce(now = new Date()) {
    const l1 = env.SLA_L1_MINUTES * MIN;
    const l2 = env.SLA_L2_MINUTES * MIN;
    const overdue = await escalationRepository.findOverdue(new Date(now.getTime() - l1).toISOString());
    let escalated = 0;

    for (const r of overdue) {
      if (!r.submitted_at) continue;
      const submitted = new Date(r.submitted_at).getTime();
      const target: 1 | 2 = now.getTime() - submitted >= l2 ? 2 : 1;
      const scheme = r.scheme_id ? await schemesRepository.findById(r.scheme_id) : null;
      const districtId = scheme?.district_id ?? null;
      for (const level of ([1, 2] as const).filter((l) => l > (r.escalation_level ?? 0) && l <= target)) {
        const created = await escalationRepository.escalate(
          r.id, level, TARGET_ROLES[level].join('+'), new Date(submitted + l1).toISOString(), new Date(submitted + l2).toISOString(),
        );
        if (!created) continue;
        escalated++;
        await this.notify(r.id, r.farmer_name, level, districtId, level === 1 ? env.SLA_L1_MINUTES : env.SLA_L2_MINUTES);
      }
    }
    return { checked: overdue.length, escalated };
  },

  /** Best effort and recorded: a failed email never undoes the escalation. */
  async notify(requestId: string, farmerName: string, level: 1 | 2, districtId: string | null, minutes: number) {
    const people = (await Promise.all(TARGET_ROLES[level].map((role) => escalationRepository.recipients(role === 'super_admin' ? null : districtId, [role])))).flat();
    for (const p of people) {
      const r = await emailService.send({ email: p.email, name: p.full_name }, `SYNJAL escalation L${level}: request ${requestId}`, templates.escalation(level, requestId, farmerName, Math.round(minutes / 60)));
      await auditLogsRepository.append({
        actorUserId: null, actorRole: 'system', actorName: 'escalation-worker', action: r.sent ? 'ESCALATION_NOTIFIED' : 'ESCALATION_NOTIFY_FAILED',
        targetEntity: 'irrigation_request', targetId: requestId, districtId, details: { level, recipient: p.email, reason: r.reason ?? null },
      });
    }
  },

  async list(ctx: AuthContext, f: { page: number; limit: number }) {
    const schemeIds = await schemesRepository.idsInDistrict(ctx.districtId);
    if (schemeIds && schemeIds.length === 0) return { data: [], meta: toMeta(f, 0) };
    const { rows, total } = await escalationRepository.listEscalated(schemeIds, rangeFor(f));
    return { data: rows, meta: toMeta(f, total) };
  },
};

/** In-process scheduler (opt-in via ESCALATION_WORKER_ENABLED). Overlapping passes are skipped; correctness does not depend on it. */
export function startEscalationWorker(intervalMs = MIN) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const r = await escalationService.runOnce();
      if (r.escalated) console.log(`escalation worker: escalated ${r.escalated} of ${r.checked} overdue requests`);
    } catch (e) {
      console.error('escalation worker pass failed:', e instanceof Error ? e.message : 'unknown error');
    } finally { running = false; }
  };
  return setInterval(tick, intervalMs);
}

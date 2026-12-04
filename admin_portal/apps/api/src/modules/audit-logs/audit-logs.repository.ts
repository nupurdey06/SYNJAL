import { randomUUID } from 'node:crypto';
import { supabaseAdmin } from '../../lib/supabase.js';

export interface AuditEvent {
  actorUserId: string | null;
  actorRole: string;
  actorName: string;
  action: string;
  targetEntity: string;
  targetId: string;
  districtId?: string | null;
  details?: Record<string, unknown>;
}

export const auditLogsRepository = {
  /** Append-only: this module only ever inserts. Never pass secrets or tokens in `details`. */
  async append(e: AuditEvent): Promise<void> {
    const { error } = await supabaseAdmin.from('audit_logs').insert({
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      // actor_user_id is plain NOT NULL text with no FK (verified live): it holds the authority_profiles id, or 'system'.
      actor_user_id: e.actorUserId ?? 'system',
      actor_role: e.actorRole,
      actor_name: e.actorName,
      action: e.action,
      target_entity: e.targetEntity,
      target_id: e.targetId,
      district_id: e.districtId ?? null,
      details: e.details ?? null,
    });
    if (error) throw error;
  },

  async list(filters: { action?: string; actorUserId?: string; districtId?: string; actorAuthorityId?: string; from?: string; to?: string }, range: { from: number; to: number }) {
    let q = supabaseAdmin.from('audit_logs').select('*', { count: 'exact' });
    if (filters.action) q = q.eq('action', filters.action);
    if (filters.actorUserId) q = q.eq('actor_user_id', filters.actorUserId);
    if (filters.districtId) q = q.eq('district_id', filters.districtId);
    if (filters.actorAuthorityId) q = q.eq('actor_user_id', filters.actorAuthorityId);
    if (filters.from) q = q.gte('timestamp', filters.from);
    if (filters.to) q = q.lte('timestamp', filters.to);
    const { data, error, count } = await q.order('timestamp', { ascending: false }).range(range.from, range.to);
    if (error) throw error;
    return { rows: data ?? [], total: count };
  },
};

import { supabaseAdmin } from '../../lib/supabase.js';

export interface OpenRequest {
  id: string; farmer_name: string; scheme_id: string | null; submitted_at: string | null; escalation_level: number | null;
}

export const escalationRepository = {
  /** Open = nobody has reviewed it yet. Requests past the L1 cutoff and not yet at level 2. */
  async findOverdue(l1Cutoffs: string): Promise<OpenRequest[]> {
    const { data, error } = await supabaseAdmin.from('irrigation_requests')
      .select('id, farmer_name, scheme_id, submitted_at, escalation_level')
      .in('status', ['submitted', 'under_review']).is('reviewed_at', null).lte('submitted_at', l1Cutoffs).limit(500);
    if (error) throw error;
    return ((data ?? []) as OpenRequest[]).filter((r) => (r.escalation_level ?? 0) < 2);
  },

  /** Idempotent and atomic (SQL function): returns false when this level was already recorded or the request is no longer open. */
  async escalate(requestId: string, level: 1 | 2, toRole: string, l1Due: string, l2Due: string): Promise<boolean> {
    const { data, error } = await supabaseAdmin.rpc('portal_escalate_request', {
      p_request_id: requestId, p_level: level, p_to_role: toRole, p_l1_due: l1Due, p_l2_due: l2Due,
    });
    if (error) throw error;
    return (data as { created?: boolean } | null)?.created === true;
  },

  async recipients(districtId: string | null, roles: string[]): Promise<{ email: string; full_name: string }[]> {
    let q = supabaseAdmin.from('authority_profiles').select('email, full_name, role, district_id, is_active').in('role', roles).eq('is_active', true);
    if (districtId) q = q.eq('district_id', districtId);
    const { data, error } = await q;
    if (error) throw error;
    return ((data ?? []) as { email: string | null; full_name: string; role: string; district_id: string | null }[])
      .filter((r) => r.email && (r.role === 'super_admin' || r.district_id === districtId))
      .map((r) => ({ email: r.email as string, full_name: r.full_name }));
  },

  async listEscalated(schemeIds: string[] | null, range: { from: number; to: number }) {
    let q = supabaseAdmin.from('irrigation_requests')
      .select('id, farmer_id, farmer_name, scheme_id, status, submitted_at, escalation_level, escalated_to_role, escalated_at, sla_l1_due_at, sla_l2_due_at', { count: 'exact' })
      .gt('escalation_level', 0);
    if (schemeIds) q = q.in('scheme_id', schemeIds);
    const { data, error, count } = await q.order('escalated_at', { ascending: false }).range(range.from, range.to);
    if (error) throw error;
    return { rows: data ?? [], total: count };
  },
};

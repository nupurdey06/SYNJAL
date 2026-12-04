import { supabaseAdmin } from '../../lib/supabase.js';

export interface RequestRow {
  id: string; farmer_id: string | null; farmer_name: string; farm_id: string | null; plot_id: string | null; scheme_id: string | null;
  crop_name: string; crop_stage: string; requested_hours: number; estimated_volume_litres: number; urgency: string;
  notes: string | null; status: string; submitted_at: string | null; officer_id: string | null; officer_name: string | null;
  reviewed_at: string | null; decision_reason: string | null; allocated_hours: number | null; allocated_volume_litres: number | null;
  request_category: string | null; appeal_details: string | null; review_note: string | null; escalation_level: number | null;
  workflow_stage: string | null; assigned_dm_id: string | null; sector_role: string | null; assigned_officer_id: string | null; executed_at: string | null; execution_notes: string | null; verified_at: string | null;
}

export interface WorkflowEvent { id: string; action: string; from_stage: string | null; to_stage: string | null; actor_name: string; actor_role: string; note: string | null; subject: string | null; created_at: string }

export const requestsRepository = {
  async list(opts: { schemeIds: string[] | null; status?: string; schemeId?: string; category?: 'water' | 'electricity'; escalated?: boolean; stage?: string; scope?: import('./visibility.js').RequestScope; from?: string; to?: string }, range: { from: number; to: number }) {
    let q = supabaseAdmin.from('irrigation_requests').select('*', { count: 'exact' });
    if (opts.schemeIds) q = q.in('scheme_id', opts.schemeIds);
    if (opts.schemeId) q = q.eq('scheme_id', opts.schemeId);
    if (opts.status) q = q.eq('status', opts.status);
    // A NULL category is a legacy water request (column default is 'water').
    if (opts.category === 'electricity') q = q.eq('request_category', 'electricity');
    if (opts.category === 'water') q = q.or('request_category.eq.water,request_category.is.null');
    if (opts.escalated) q = q.gt('escalation_level', 0);
    if (opts.stage === 'new') q = q.is('workflow_stage', null);
    else if (opts.stage) q = q.eq('workflow_stage', opts.stage);
    if (opts.scope?.assignedDmId) q = q.or(`assigned_dm_id.eq.${opts.scope.assignedDmId},escalation_level.gt.0`);
    if (opts.scope?.sectorRole) q = q.or(`assigned_officer_id.eq.${opts.scope.officerId},and(assigned_officer_id.is.null,sector_role.eq.${opts.scope.sectorRole})`).in('workflow_stage', ['sector_assigned', 'work_done', 'resolved']);
    if (opts.from) q = q.gte('submitted_at', opts.from);
    if (opts.to) q = q.lte('submitted_at', opts.to);
    const { data, error, count } = await q.order('submitted_at', { ascending: false }).range(range.from, range.to);
    if (error) throw error;
    return { rows: (data ?? []) as RequestRow[], total: count };
  },

  async findById(id: string): Promise<RequestRow | null> {
    const { data, error } = await supabaseAdmin.from('irrigation_requests').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return (data as RequestRow | null) ?? null;
  },

  async events(requestId: string): Promise<WorkflowEvent[]> {
    const { data, error } = await supabaseAdmin.from('request_workflow_events')
      .select('id, action, from_stage, to_stage, actor_name, actor_role, note, subject, created_at').eq('request_id', requestId).order('created_at', { ascending: true }).limit(100);
    // Until the workflow migration (0004) is applied the history table does not exist; the request itself must still load.
    if (error && ['PGRST205', '42P01'].includes(error.code ?? '')) return [];
    if (error) throw error;
    return (data ?? []) as WorkflowEvent[];
  },
};

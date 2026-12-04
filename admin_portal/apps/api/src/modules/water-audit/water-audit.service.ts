import { supabaseAdmin } from '../../lib/supabase.js';
import { rangeFor, toMeta } from '../../common/http/pagination.js';
import type { AuthContext } from '../auth/auth.types.js';
import { schemesRepository } from '../schemes/schemes.repository.js';

export const waterAuditService = {
  /** Stored audit records only. Nothing is recomputed or estimated here. */
  async list(ctx: AuthContext, f: { schemeId?: string; page: number; limit: number }) {
    const schemeIds = await schemesRepository.idsInDistrict(ctx.districtId);
    if (schemeIds && (schemeIds.length === 0 || (f.schemeId && !schemeIds.includes(f.schemeId)))) return { data: [], meta: toMeta(f, 0) };
    let q = supabaseAdmin.from('water_energy_audits').select('*', { count: 'exact' });
    if (schemeIds) q = q.in('scheme_id', schemeIds);
    if (f.schemeId) q = q.eq('scheme_id', f.schemeId);
    const r = rangeFor(f);
    const { data, error, count } = await q.order('period_end', { ascending: false }).range(r.from, r.to);
    if (error) throw error;
    return { data: data ?? [], meta: toMeta(f, count) };
  },
};

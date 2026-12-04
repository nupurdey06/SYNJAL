import { supabaseAdmin } from '../../lib/supabase.js';

export interface SchemeRow {
  id: string; code: string; name: string; district_id: string | null; block_id: string | null;
  source_river_canal: string; installed_capacity_kw: number; discharge_capacity_lps: number;
  command_area_hectares: number; total_pumps: number;
}

export const schemesRepository = {
  async list(districtId: string | null, range: { from: number; to: number }) {
    let q = supabaseAdmin.from('schemes').select('*', { count: 'exact' });
    if (districtId) q = q.eq('district_id', districtId);
    const { data, error, count } = await q.order('name').range(range.from, range.to);
    if (error) throw error;
    return { rows: (data ?? []) as SchemeRow[], total: count };
  },

  async findById(id: string): Promise<SchemeRow | null> {
    const { data, error } = await supabaseAdmin.from('schemes').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return (data as SchemeRow | null) ?? null;
  },

  /** IDs of schemes inside a district; null district = unrestricted. Used to scope scheme-linked data. */
  async idsInDistrict(districtId: string | null): Promise<string[] | null> {
    if (!districtId) return null;
    const { data, error } = await supabaseAdmin.from('schemes').select('id').eq('district_id', districtId);
    if (error) throw error;
    return (data ?? []).map((r) => (r as { id: string }).id);
  },
};

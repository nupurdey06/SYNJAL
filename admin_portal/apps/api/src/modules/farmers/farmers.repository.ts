import { supabaseAdmin } from '../../lib/supabase.js';

export interface FarmerRow {
  id: string; farmer_id: string; full_name: string; mobile: string; email: string | null; address: string;
  district_id: string | null; block_id: string | null; gram_panchayat: string; village: string;
  verification_status: string; associated_scheme_id: string | null; district_name: string | null;
  block_name: string | null; scheme_name: string | null;
}

export const farmersRepository = {
  async search(opts: { districtId: string | null; q?: string; status?: string }, range: { from: number; to: number }) {
    let q = supabaseAdmin
      .from('farmer_profiles')
      .select('id,farmer_id,full_name,mobile,district_id,district_name,block_name,village,scheme_name,associated_scheme_id,verification_status', { count: 'exact' });
    if (opts.districtId) q = q.eq('district_id', opts.districtId);
    if (opts.status) q = q.eq('verification_status', opts.status);
    if (opts.q) q = q.or(`farmer_id.ilike.%${opts.q}%,full_name.ilike.%${opts.q}%,mobile.ilike.%${opts.q}%,email.ilike.%${opts.q}%`);
    const { data, error, count } = await q.order('full_name').range(range.from, range.to);
    if (error) throw error;
    return { rows: (data ?? []) as Partial<FarmerRow>[], total: count };
  },

  async findByFarmerId(farmerId: string): Promise<FarmerRow | null> {
    const { data, error } = await supabaseAdmin.from('farmer_profiles').select('*').eq('farmer_id', farmerId).maybeSingle();
    if (error) throw error;
    return (data as FarmerRow | null) ?? null;
  },

  async farms(farmerId: string) {
    const { data, error } = await supabaseAdmin.from('farms').select('id,name,total_area_acres,village,scheme_id').eq('farmer_id', farmerId);
    if (error) throw error;
    return data ?? [];
  },

  async crops(farmerId: string) {
    const { data, error } = await supabaseAdmin
      .from('farm_crops').select('id,farm_id,crop_name,season,sowing_date,estimated_harvest_date,current_stage_name,active').eq('farmer_id', farmerId);
    if (error) throw error;
    return data ?? [];
  },

  async requests(farmerId: string) {
    const { data, error } = await supabaseAdmin
      .from('irrigation_requests').select('id,crop_name,requested_hours,status,submitted_at,reviewed_at,decision_reason').eq('farmer_id', farmerId)
      .order('submitted_at', { ascending: false }).limit(50);
    if (error) throw error;
    return data ?? [];
  },
};

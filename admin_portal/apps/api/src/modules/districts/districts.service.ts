import { supabaseAdmin } from '../../lib/supabase.js';
import type { AuthContext } from '../auth/auth.types.js';

export const districtsService = {
  async list(ctx: AuthContext) {
    let q = supabaseAdmin.from('districts').select('id,name,odia_name');
    if (ctx.districtId) q = q.eq('id', ctx.districtId);
    const { data, error } = await q.order('name');
    if (error) throw error;
    return data ?? [];
  },
};

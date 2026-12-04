import { supabaseAdmin } from '../../lib/supabase.js';
import type { AuthorityProfileRow } from './auth.types.js';

export const authRepository = {
  async findAuthorityByAuthUserId(authUserId: string): Promise<AuthorityProfileRow | null> {
    const { data, error } = await supabaseAdmin.from('authority_profiles').select('id, auth_user_id, email, full_name, role, district_id, is_active').eq('auth_user_id', authUserId).maybeSingle();
    if (error) throw error;
    return (data as AuthorityProfileRow | null) ?? null;
  },

  async verifyAccessToken(token: string): Promise<{ id: string; email: string | null } | null> {
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data.user) return null;
    return { id: data.user.id, email: data.user.email ?? null };
  },
};

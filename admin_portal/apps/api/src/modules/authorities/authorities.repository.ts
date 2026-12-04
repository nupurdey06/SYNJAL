import { randomUUID } from 'node:crypto';
import { supabaseAdmin } from '../../lib/supabase.js';

export interface AuthorityRow {
  id: string; auth_user_id: string; email: string | null; full_name: string; role: string;
  district_id: string | null; is_active: boolean; created_at?: string;
}
const COLS = 'id, auth_user_id, email, full_name, role, district_id, is_active, created_at';

export const authoritiesRepository = {
  async list(districtId: string | null, range: { from: number; to: number }) {
    let q = supabaseAdmin.from('authority_profiles').select(COLS, { count: 'exact' });
    if (districtId) q = q.eq('district_id', districtId);
    const { data, error, count } = await q.order('created_at', { ascending: false }).range(range.from, range.to);
    if (error) throw error;
    return { rows: (data ?? []) as AuthorityRow[], total: count };
  },

  async findById(id: string): Promise<AuthorityRow | null> {
    const { data, error } = await supabaseAdmin.from('authority_profiles').select(COLS).eq('id', id).maybeSingle();
    if (error) throw error;
    return (data as AuthorityRow | null) ?? null;
  },

  /** Exact (case-insensitive) email match among portal officials. */
  async findByEmail(email: string): Promise<AuthorityRow | null> {
    const { data, error } = await supabaseAdmin.from('authority_profiles').select(COLS).ilike('email', email).limit(1);
    if (error) throw error;
    return ((data ?? [])[0] as AuthorityRow | undefined) ?? null;
  },

  async emailTaken(email: string): Promise<boolean> {
    const { data: a, error } = await supabaseAdmin.from('authority_profiles').select('id').ilike('email', email).limit(1);
    if (error) throw error;
    return (a ?? []).length > 0;
  },

  /** Read-only check: an address that belongs to a farmer is never converted into an official. */
  async isFarmerEmail(email: string): Promise<boolean> {
    const { data, error } = await supabaseAdmin.from('user_profiles').select('id').ilike('email', email).limit(1);
    if (error) throw error;
    return (data ?? []).length > 0;
  },

  async insert(row: Omit<AuthorityRow, 'id' | 'is_active'> & { created_by: string }): Promise<string> {
    const id = randomUUID();
    const { error } = await supabaseAdmin.from('authority_profiles').insert({ id, ...row, is_active: true });
    if (error) throw error;
    return id;
  },

  async setActive(id: string, isActive: boolean): Promise<void> {
    const { error } = await supabaseAdmin.from('authority_profiles').update({ is_active: isActive, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) throw error;
  },

  /** Single-use, expiring Supabase link that lets the official set their own password. No password is ever generated or emailed. */
  async createAuthUserWithLink(email: string, redirectTo: string): Promise<{ authUserId: string; link: string }> {
    const { data, error } = await supabaseAdmin.auth.admin.generateLink({ type: 'invite', email, options: { redirectTo } });
    if (error || !data?.user || !data.properties?.action_link) throw new Error(error?.message ?? 'link generation failed');
    return { authUserId: data.user.id, link: data.properties.action_link };
  },

  async recoveryLink(email: string, redirectTo: string): Promise<string> {
    const { data, error } = await supabaseAdmin.auth.admin.generateLink({ type: 'recovery', email, options: { redirectTo } });
    if (error || !data?.properties?.action_link) throw new Error(error?.message ?? 'link generation failed');
    return data.properties.action_link;
  },

  async deleteAuthUser(authUserId: string): Promise<void> {
    await supabaseAdmin.auth.admin.deleteUser(authUserId);
  },
};

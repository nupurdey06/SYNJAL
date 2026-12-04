import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from './helpers/fake-supabase.js';

const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('../src/lib/supabase.js', () => ({ get supabaseAdmin() { return state.client; }, supabaseAnon: {} }));
const { createApp } = await import('../src/app.js');

const logs = [
  { id: '1', district_id: 'd1', actor_user_id: 'a-off1' },
  { id: '2', district_id: 'd1', actor_user_id: 'a-other' },
  { id: '3', district_id: 'd2', actor_user_id: 'a-off2' },
];
state.client = createFakeSupabase({
  authority_profiles: [
    { id: 'a-admin', auth_user_id: 'u-admin', full_name: 'A', role: 'super_admin', district_id: null, is_active: true },
    { id: 'a-dm1', auth_user_id: 'u-dm1', full_name: 'D', role: 'district_magistrate', district_id: 'd1', is_active: true },
    { id: 'a-off1', auth_user_id: 'u-off1', full_name: 'O', role: 'officer', district_id: 'd1', is_active: true },
  ],
  audit_logs: logs,
}, Object.fromEntries(['admin', 'dm1', 'off1'].map((k) => [`t-${k}`, { id: `u-${k}`, email: k }]))).client;
const ids = async (t: string) => (await request(createApp()).get('/api/v1/audit-logs').set('Authorization', `Bearer ${t}`)).body.data.map((l: { id: string }) => l.id);

describe('audit log visibility', () => {
  it('super admin sees all, DM their district, an official only their own actions', async () => {
    expect(await ids('t-admin')).toEqual(['1', '2', '3']);
    expect(await ids('t-dm1')).toEqual(['1', '2']);
    expect(await ids('t-off1')).toEqual(['1']);
  });
});

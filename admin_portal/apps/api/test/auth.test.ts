import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from './helpers/fake-supabase.js';

const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('../src/lib/supabase.js', () => ({
  get supabaseAdmin() { return state.client; },
  supabaseAnon: {},
}));

const { createApp } = await import('../src/app.js');
const app = createApp();

const profiles = [
  { id: 'p-admin', auth_user_id: 'u-admin', email: 'a@x.gov', full_name: 'Admin', role: 'super_admin', district_id: null, is_active: true },
  { id: 'p-dm', auth_user_id: 'u-dm', email: 'd@x.gov', full_name: 'DM', role: 'district_magistrate', district_id: 'dist-1', is_active: true },
  { id: 'p-farmer', auth_user_id: 'u-farmer', email: 'f@x.in', full_name: 'Farmer', role: 'farmer', district_id: null, is_active: true },
  { id: 'p-off', auth_user_id: 'u-off', email: 'o@x.gov', full_name: 'Off', role: 'officer', district_id: null, is_active: true },
  { id: 'p-off2', auth_user_id: 'u-off2', email: 'o2@x.gov', full_name: 'Off2', role: 'officer', district_id: 'dist-1', is_active: false },
];
const users = Object.fromEntries(['admin', 'dm', 'farmer', 'off', 'off2', 'ghost'].map((k) => [`t-${k}`, { id: `u-${k}`, email: `${k}@x` }]));

beforeEach(() => {
  state.client = createFakeSupabase({ authority_profiles: profiles, user_profiles: [{ id: 'up-x', auth_user_id: 'u-x', role: 'super_admin' }] }, { ...users, 't-x': { id: 'u-x', email: 'x@x' } }).client;
});

const me = (token?: string) => {
  const r = request(app).get('/api/v1/auth/me');
  return token ? r.set('Authorization', `Bearer ${token}`) : r;
};

describe('GET /auth/me', () => {
  it('rejects a missing token with 401', async () => {
    const res = await me();
    expect(res.status).toBe(401);
    expect(res.body.errorCode).toBe('UNAUTHORIZED');
  });
  it('rejects an invalid token with 401', async () => {
    expect((await me('nope')).status).toBe(401);
  });
  it('returns trusted role, permissions and no district for super admin', async () => {
    const res = await me('t-admin');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ role: 'super_admin', districtId: null });
    expect(res.body.data.permissions).toContain('audit_logs:read');
  });
  it('scopes a district magistrate to the assigned district', async () => {
    const res = await me('t-dm');
    expect(res.body.data).toMatchObject({ role: 'district_magistrate', districtId: 'dist-1' });
  });
  it('403s farmers, unprofiled users, officers without jurisdiction and deactivated accounts', async () => {
    expect((await me('t-farmer')).body.errorCode).toBe('ACCOUNT_NOT_AUTHORISED');
    expect((await me('t-ghost')).body.errorCode).toBe('ACCOUNT_NOT_AUTHORISED');
    expect((await me('t-off')).body.errorCode).toBe('NO_JURISDICTION');
    expect((await me('t-off2')).body.errorCode).toBe('ACCOUNT_DEACTIVATED');
  });
  it('ignores a client-writable user_profiles.role: super_admin there grants nothing', async () => {
    const res = await me('t-x');
    expect(res.status).toBe(403);
    expect(res.body.errorCode).toBe('ACCOUNT_NOT_AUTHORISED');
  });
});

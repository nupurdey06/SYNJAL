import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { ROLES, ROLE_PERMISSIONS } from '../src/modules/auth/permissions.js';
import { createFakeSupabase } from './helpers/fake-supabase.js';

const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('../src/lib/supabase.js', () => ({ get supabaseAdmin() { return state.client; }, supabaseAnon: {} }));
const { createApp } = await import('../src/app.js');

state.client = createFakeSupabase({
  authority_profiles: ROLES.map((r) => ({ id: `a-${r}`, auth_user_id: `u-${r}`, full_name: r, role: r, district_id: r === 'super_admin' ? null : 'd1', is_active: true })),
  districts: [{ id: 'd1', name: 'Khordha' }, { id: 'd2', name: 'Cuttack' }],
  schemes: [{ id: 's1', district_id: 'd1' }],
  pumps: [{ id: 'p1', scheme_id: 's1' }],
  farmer_profiles: [{ id: 'f1', district_id: 'd1' }],
  irrigation_requests: [{ id: 'r1', scheme_id: 's1', status: 'submitted', escalation_level: 0 }],
}, Object.fromEntries(ROLES.map((r) => [`t-${r}`, { id: `u-${r}`, email: r }]))).client;
const get = (t: string) => request(createApp()).get('/api/v1/dashboard/districts').set('Authorization', `Bearer ${t}`);

describe('GET /dashboard/districts', () => {
  it('only super_admin holds dashboard:system', () => {
    expect(ROLES.filter((r) => (ROLE_PERMISSIONS[r] as readonly string[]).includes('dashboard:system'))).toEqual(['super_admin']);
  });
  it.each(ROLES.filter((r) => r !== 'super_admin'))('%s gets 403', async (role) => {
    expect((await get(`t-${role}`)).status).toBe(403);
  });
  it('super admin gets a per-district rollup including districts with no schemes', async () => {
    const res = await get('t-super_admin');
    expect(res.status).toBe(200);
    expect(res.body.data.totals).toMatchObject({ districts: 2, schemes: 1, openRequests: 1 });
    expect(res.body.data.districts.map((d: { name: string; schemes: number }) => [d.name, d.schemes])).toEqual([['Khordha', 1], ['Cuttack', 0]]);
  });
});

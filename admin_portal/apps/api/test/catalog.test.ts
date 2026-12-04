import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from './helpers/fake-supabase.js';

const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('../src/lib/supabase.js', () => ({ get supabaseAdmin() { return state.client; }, supabaseAnon: {} }));
const { createApp } = await import('../src/app.js');
const app = createApp();

const tables = () => ({
  authority_profiles: [
    { id: 'p-admin', auth_user_id: 'u-admin', full_name: 'Admin', role: 'super_admin', district_id: null, is_active: true },
    { id: 'p-dm1', auth_user_id: 'u-dm1', full_name: 'DM One', role: 'district_magistrate', district_id: 'd1', is_active: true },
    { id: 'p-mun', auth_user_id: 'u-mun', full_name: 'Mun', role: 'municipality', district_id: 'd1', is_active: true },
    { id: 'p-op', auth_user_id: 'u-op', full_name: 'Op', role: 'operator', district_id: 'd1', is_active: true },
  ],
  schemes: [
    { id: 's1', code: 'S1', name: 'Scheme 1', district_id: 'd1', is_active: true },
    { id: 's2', code: 'S2', name: 'Scheme 2', district_id: 'd2', is_active: true },
  ],
  pumps: [
    { id: 'pu1', scheme_id: 's1', name: 'P1', status: 'running' },
    { id: 'pu2', scheme_id: 's2', name: 'P2', status: 'running' },
  ],
  pump_telemetry: [
    { id: 1, pump_id: 'pu1', timestamp: '2026-01-01T00:00:00Z', is_simulated: true },
    { id: 2, pump_id: 'pu1', timestamp: '2026-01-02T00:00:00Z', is_simulated: null },
  ],
  farmer_profiles: [
    { id: 'f1', farmer_id: 'F-1', full_name: 'A', mobile: '9876543210', email: 'a@x.in', district_id: 'd1', is_active: true },
    { id: 'f2', farmer_id: 'F-2', full_name: 'B', mobile: '9876500000', email: 'b@x.in', district_id: 'd2', is_active: true },
  ],
  farms: [], farm_crops: [], audit_logs: [],
  irrigation_requests: [
    { id: 'r1', scheme_id: 's1', status: 'x', reviewed_at: null },
    { id: 'r2', scheme_id: 's2', status: 'x', reviewed_at: null },
  ],
});
const users = Object.fromEntries(['admin', 'dm1', 'mun', 'op'].map((k) => [`t-${k}`, { id: `u-${k}`, email: `${k}@x` }]));
let writes: { table: string; op: string; values: unknown }[];

beforeEach(() => {
  const f = createFakeSupabase(tables(), users);
  state.client = f.client;
  writes = f.writes;
});
const get = (path: string, token?: string) => {
  const r = request(app).get(`/api/v1${path}`);
  return token ? r.set('Authorization', `Bearer ${token}`) : r;
};

describe('authentication and permission guards', () => {
  it('requires a token on every catalog route', async () => {
    for (const p of ['/schemes', '/farmers', '/irrigation-requests', '/pumps', '/audit-logs', '/dashboard/summary']) {
      expect((await get(p)).status).toBe(401);
    }
  });
  it('gives operators (no scheme assignments) no data access', async () => {
    expect((await get('/schemes', 't-op')).status).toBe(403);
  });
  it('audit logs: roles without the permission get 403; DM and super admin are allowed (scoped in the service)', async () => {
    expect((await get('/audit-logs', 't-op')).status).toBe(403);
    expect((await get('/audit-logs', 't-dm1')).status).toBe(200);
    expect((await get('/audit-logs', 't-admin')).status).toBe(200);
  });
});

describe('district jurisdiction', () => {
  it('lists only the magistrate\'s district schemes; super admin sees all', async () => {
    expect((await get('/schemes', 't-dm1')).body.data.map((s: { id: string }) => s.id)).toEqual(['s1']);
    expect((await get('/schemes', 't-admin')).body.data).toHaveLength(2);
  });
  it('returns 404 (not 403) for another district\'s scheme, pump telemetry, farmer and request', async () => {
    expect((await get('/schemes/s2', 't-dm1')).status).toBe(404);
    expect((await get('/pumps/pu2/telemetry', 't-dm1')).status).toBe(404);
    expect((await get('/farmers/F-2', 't-dm1')).status).toBe(404);
    expect((await get('/irrigation-requests/r2', 't-dm1')).status).toBe(404);
  });
  it('scopes requests and pumps via schemes', async () => {
    expect((await get('/irrigation-requests', 't-dm1')).body.data.map((r: { id: string }) => r.id)).toEqual(['r1']);
    expect((await get('/pumps', 't-dm1')).body.data.map((p: { id: string }) => p.id)).toEqual(['pu1']);
  });
  it('does not let a scheme filter escape the district', async () => {
    expect((await get('/irrigation-requests?schemeId=s2', 't-dm1')).body.data).toEqual([]);
  });
  it('reports district-scoped dashboard counts', async () => {
    const res = await get('/dashboard/summary', 't-dm1');
    expect(res.body.data).toMatchObject({ scope: 'district', farmers: 1, schemes: 1, pumps: 1, requests: 1 });
  });
});

describe('farmers', () => {
  it('masks the mobile in lists', async () => {
    const res = await get('/farmers', 't-dm1');
    expect(res.body.data[0].mobile).toBe('••••••3210');
  });
  it('writes a VIEWED_FARMER_PROFILE audit event before returning detail', async () => {
    const res = await get('/farmers/F-1', 't-dm1');
    expect(res.status).toBe(200);
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ table: 'audit_logs', op: 'insert' });
    expect(writes[0]?.values).toMatchObject({ action: 'VIEWED_FARMER_PROFILE', target_id: 'F-1', actor_role: 'district_magistrate' });
  });
  it('does not audit or return out-of-jurisdiction farmers', async () => {
    await get('/farmers/F-2', 't-dm1');
    expect(writes).toHaveLength(0);
  });
});

describe('pump detail', () => {
  it('requires a token', async () => {
    expect((await get('/pumps/pu1')).status).toBe(401);
  });
  it('returns the pump to super admin and to the district owner', async () => {
    expect((await get('/pumps/pu1', 't-admin')).body.data).toMatchObject({ id: 'pu1', scheme_id: 's1' });
    expect((await get('/pumps/pu1', 't-dm1')).status).toBe(200);
  });
  it('returns 404 for another district\'s pump and for an unknown pump', async () => {
    expect((await get('/pumps/pu2', 't-dm1')).status).toBe(404);
    expect((await get('/pumps/nope', 't-admin')).status).toBe(404);
  });
  it('403s roles without pumps:read', async () => {
    expect((await get('/pumps/pu1', 't-mun')).status).toBe(403);
  });
});

describe('telemetry honesty', () => {
  it('never labels unrecorded sources as measured', async () => {
    const res = await get('/pumps/pu1/telemetry', 't-admin');
    expect(res.body.data.readings.map((r: { dataOrigin: string }) => r.dataOrigin).sort()).toEqual(['SIMULATED', 'UNSPECIFIED']);
  });
});

describe('input validation', () => {
  it('rejects bad pagination', async () => {
    expect((await get('/schemes?limit=1000', 't-admin')).status).toBe(400);
  });
});

import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE_PERMISSIONS, ROLES, type Permission } from '../src/modules/auth/permissions.js';
import { createFakeSupabase } from './helpers/fake-supabase.js';

const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('../src/lib/supabase.js', () => ({ get supabaseAdmin() { return state.client; }, supabaseAnon: {} }));
const { createApp } = await import('../src/app.js');
const app = createApp();

// Every protected endpoint and the permission that guards it. All target records inside district d1.
const ENDPOINTS: { path: string; permission: Permission }[] = [
  { path: '/dashboard/summary', permission: 'dashboard:read' },
  { path: '/districts', permission: 'districts:read' },
  { path: '/schemes', permission: 'schemes:read' },
  { path: '/schemes/s1', permission: 'schemes:read' },
  { path: '/farmers', permission: 'farmers:read' },
  { path: '/farmers/F-1', permission: 'farmers:read' },
  { path: '/irrigation-requests', permission: 'requests:read' },
  { path: '/pumps', permission: 'pumps:read' },
  { path: '/pumps/pu1/telemetry', permission: 'monitoring:read' },
  { path: '/water-audits', permission: 'water_audits:read' },
  { path: '/audit-logs', permission: 'audit_logs:read' },
];

const tables = () => ({
  authority_profiles: [
    ...ROLES.map((r) => ({ id: `p-${r}`, auth_user_id: `u-${r}`, full_name: r, role: r, district_id: r === 'super_admin' ? null : 'd1', is_active: true })),
    { id: 'p-farmer', auth_user_id: 'u-farmer', full_name: 'Farmer', role: 'farmer', district_id: null, is_active: true },
    { id: 'p-admin', auth_user_id: 'u-admin', full_name: 'Legacy admin', role: 'admin', district_id: 'd1', is_active: true },
  ],
  districts: [{ id: 'd1', name: 'D1' }],
  schemes: [{ id: 's1', code: 'S1', name: 'S1', district_id: 'd1', is_active: true }],
  pumps: [{ id: 'pu1', scheme_id: 's1', name: 'P1' }],
  pump_telemetry: [],
  farmer_profiles: [{ id: 'f1', farmer_id: 'F-1', full_name: 'A', mobile: '9876543210', district_id: 'd1', is_active: true }],
  farms: [], farm_crops: [], audit_logs: [], water_energy_audits: [],
  irrigation_requests: [{ id: 'r1', scheme_id: 's1', reviewed_at: null }],
});
const users = Object.fromEntries([...ROLES, 'farmer', 'admin'].map((r) => [`t-${r}`, { id: `u-${r}`, email: `${r}@x` }]));
beforeEach(() => { state.client = createFakeSupabase(tables(), users).client; });

const call = (path: string, token: string) => request(app).get(`/api/v1${path}`).set('Authorization', `Bearer ${token}`);

describe.each(ROLES)('role %s', (role) => {
  it.each(ENDPOINTS)('GET $path', async ({ path, permission }) => {
    const allowed = ROLE_PERMISSIONS[role].includes(permission);
    const res = await call(path, `t-${role}`);
    expect(res.status, `${role} ${path}`).toBe(allowed ? 200 : 403);
  });
});

describe('accounts that are not portal users', () => {
  it.each(['farmer', 'admin'])('"%s" profile gets 403 ACCOUNT_NOT_AUTHORISED on every endpoint', async (role) => {
    for (const { path } of ENDPOINTS) {
      const res = await call(path, `t-${role}`);
      expect(res.status, `${role} ${path}`).toBe(403);
      expect(res.body.errorCode).toBe('ACCOUNT_NOT_AUTHORISED');
    }
  });
});

it('prints the role x endpoint matrix', async () => {
  const rows: Record<string, Record<string, number>> = {};
  for (const role of [...ROLES, 'farmer', 'admin']) {
    rows[role] = {};
    for (const { path } of ENDPOINTS) rows[role][path] = (await call(path, `t-${role}`)).status;
  }
  console.table(rows);
});

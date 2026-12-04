import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from './helpers/fake-supabase.js';

const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('../src/lib/supabase.js', () => ({ get supabaseAdmin() { return state.client; }, supabaseAnon: {} }));
const { createApp } = await import('../src/app.js');
const app = createApp();

const tables = () => ({
  authority_profiles: [
    { id: 'a-admin', auth_user_id: 'u-admin', email: 'admin@x.gov', full_name: 'Admin', role: 'super_admin', district_id: null, is_active: true },
    { id: 'a-dm1', auth_user_id: 'u-dm1', email: 'dm1@x.gov', full_name: 'DM1', role: 'district_magistrate', district_id: 'd1', is_active: true },
    { id: 'a-off2', auth_user_id: 'u-off2', email: 'off2@x.gov', full_name: 'Off2', role: 'officer', district_id: 'd2', is_active: true },
    { id: 'a-off1', auth_user_id: 'u-off1', email: 'off1@x.gov', full_name: 'Off1', role: 'officer', district_id: 'd1', is_active: true },
    { id: 'a-dmb', auth_user_id: 'u-dmb', email: 'dmb@x.gov', full_name: 'DMB', role: 'district_magistrate', district_id: 'd1', is_active: true },
  ],
  user_profiles: [{ id: 'f1', email: 'farmer@x.in', role: 'farmer' }],
  audit_logs: [],
});
const users = Object.fromEntries(['admin', 'dm1', 'off1'].map((k) => [`t-${k}`, { id: `u-${k}`, email: `${k}@x` }]));
let fake: ReturnType<typeof createFakeSupabase>;
beforeEach(() => { fake = createFakeSupabase(tables(), users); state.client = fake.client; });
const as = (t: string) => ({ post: (p: string) => request(app).post(`/api/v1${p}`).set('Authorization', `Bearer ${t}`), patch: (p: string) => request(app).patch(`/api/v1${p}`).set('Authorization', `Bearer ${t}`), get: (p: string) => request(app).get(`/api/v1${p}`).set('Authorization', `Bearer ${t}`) });
const body = { email: 'New@X.gov', fullName: 'New Person', role: 'operator', districtId: 'd2' };

describe('provisioning', () => {
  it('super admin creates an official in any district; no password is generated or returned; profile + audit written', async () => {
    const res = await as('t-admin').post('/authorities').send(body);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ email: 'new@x.gov', role: 'operator', districtId: 'd2', invitationSent: false, invitationFailure: 'EMAIL_NOT_CONFIGURED' });
    expect(JSON.stringify(res.body)).not.toMatch(/secret-token|password/i);
    const inserted = fake.writes.filter((w) => w.op === 'insert').map((w) => w.table);
    expect(inserted).toEqual(expect.arrayContaining(['authority_profiles', 'audit_logs']));
  });
  it('district magistrate is pinned to their own district and cannot mint super_admin or district_magistrate', async () => {
    const ok = await as('t-dm1').post('/authorities').send({ ...body, districtId: 'd2' });
    expect(ok.status).toBe(201);
    expect(ok.body.data.districtId).toBe('d1');
    for (const role of ['super_admin', 'district_magistrate']) {
      expect((await as('t-dm1').post('/authorities').send({ ...body, email: `${role}@x.gov`, role })).status).toBe(403);
    }
  });
  it('rejects non-creators, duplicate emails and farmer emails', async () => {
    expect((await as('t-off1').post('/authorities').send(body)).status).toBe(403);
    expect((await as('t-admin').post('/authorities').send({ ...body, email: 'dm1@x.gov' })).status).toBe(409);
    expect((await as('t-admin').post('/authorities').send({ ...body, email: 'farmer@x.in' })).status).toBe(409);
    expect((await as('t-admin').post('/authorities').send({ ...body, districtId: undefined })).status).toBe(400);
  });
  it('removes the auth user if the profile insert fails', async () => {
    const c = fake.client as unknown as { from: (t: string) => Record<string, unknown> };
    const orig = c.from;
    c.from = (t: string) => { const b = orig(t) as { insert: (v: unknown) => unknown }; if (t === 'authority_profiles') b.insert = () => Promise.resolve({ error: { message: 'boom' } }); return b; };
    const res = await as('t-admin').post('/authorities').send(body);
    expect(res.status).toBe(500);
    expect(fake.client.auth.admin.deleteUser).toHaveBeenCalledWith('auth-new@x.gov');
  });
});

describe('management', () => {
  it('DM sees only own-district officials; officers cannot list', async () => {
    expect((await as('t-dm1').get('/authorities')).body.data.every((a: { district_id: string }) => a.district_id === 'd1')).toBe(true);
    expect((await as('t-off1').get('/authorities')).status).toBe(403);
  });
  it('DM can deactivate a subordinate, not another DM, other districts, or themselves', async () => {
    expect((await as('t-dm1').patch('/authorities/a-off1/active').send({ isActive: false })).status).toBe(200);
    expect((await as('t-dm1').patch('/authorities/a-dmb/active').send({ isActive: false })).status).toBe(403);
    expect((await as('t-dm1').patch('/authorities/a-off2/active').send({ isActive: false })).status).toBe(404);
    expect((await as('t-dm1').patch('/authorities/a-dm1/active').send({ isActive: false })).status).toBe(400);
    expect((await as('t-admin').patch('/authorities/a-dmb/active').send({ isActive: false })).status).toBe(200);
  });
});

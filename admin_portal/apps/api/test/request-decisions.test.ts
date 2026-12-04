import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from './helpers/fake-supabase.js';

const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('../src/lib/supabase.js', () => ({ get supabaseAdmin() { return state.client; }, supabaseAnon: {} }));
const { createApp } = await import('../src/app.js');
const app = createApp();

const tables = {
  authority_profiles: [
    { id: 'a-admin', auth_user_id: 'u-admin', full_name: 'Admin', role: 'super_admin', district_id: null, is_active: true },
    { id: 'a-dm1', auth_user_id: 'u-dm1', full_name: 'DM1', role: 'district_magistrate', district_id: 'd1', is_active: true },
    { id: 'a-dm2', auth_user_id: 'u-dm2', full_name: 'DM2', role: 'district_magistrate', district_id: 'd2', is_active: true },
    { id: 'a-op', auth_user_id: 'u-op', full_name: 'Op', role: 'operator', district_id: 'd1', is_active: true },
  ],
  schemes: [{ id: 's1', code: 'S1', name: 'S1', district_id: 'd1', is_active: true }],
  irrigation_requests: [{ id: 'r1', scheme_id: 's1', status: 'submitted', requested_hours: 4, estimated_volume_litres: 20000, farmer_id: 'F-1', workflow_stage: 'assigned_to_dm', assigned_dm_id: 'a-dm1' },
    { id: 'tkt_1', scheme_id: 's1', status: 'submitted', requested_hours: 1, estimated_volume_litres: 0, farmer_id: 'F-1', request_category: 'electricity', workflow_stage: 'assigned_to_dm', assigned_dm_id: 'a-dm1' }],
};
const users = Object.fromEntries(['admin', 'dm1', 'dm2', 'op'].map((k) => [`t-${k}`, { id: `u-${k}`, email: `${k}@x` }]));
let rpcCalls: Record<string, unknown>[] = [];
let rpcError: string | null = null;

beforeEach(() => {
  rpcCalls = []; rpcError = null;
  state.client = createFakeSupabase(tables, users, (_fn, args) => {
    rpcCalls.push(args);
    return rpcError ? { error: { message: rpcError } } : { data: { status: 'approved' } };
  }).client;
});
const post = (token: string, body: unknown, id = 'r1') =>
  request(app).post(`/api/v1/irrigation-requests/${id}/decision`).set('Authorization', `Bearer ${token}`).send(body as object);

describe('POST /irrigation-requests/:id/decision', () => {
  it('approves, defaulting allocation to the request and taking identity from the token', async () => {
    const res = await post('t-dm1', { decision: 'APPROVED' });
    expect(res.status).toBe(200);
    expect(rpcCalls[0]).toMatchObject({ p_request_id: 'r1', p_decision: 'APPROVED', p_authority_id: 'a-dm1', p_role: 'district_magistrate', p_allocated_hours: 4, p_allocated_volume: 20000 });
  });
  it('requires a reason to reject, and no database call is made without it', async () => {
    expect((await post('t-dm1', { decision: 'REJECTED' })).status).toBe(400);
    expect((await post('t-dm1', { decision: 'REJECTED', reason: ' ' })).status).toBe(400);
    expect(rpcCalls).toHaveLength(0);
    expect((await post('t-dm1', { decision: 'REJECTED', reason: 'Canal under repair' })).status).toBe(200);
  });
  it('passes REVIEWED_NO_CHANGE through with no allocation', async () => {
    await post('t-admin', { decision: 'REVIEWED_NO_CHANGE', note: 'Checked' });
    expect(rpcCalls[0]).toMatchObject({ p_decision: 'REVIEWED_NO_CHANGE', p_note: 'Checked', p_allocated_hours: null });
  });
  it('hides requests outside the official district (404) and denies roles without requests:review (403)', async () => {
    expect((await post('t-dm2', { decision: 'APPROVED' })).status).toBe(404);
    expect((await post('t-op', { decision: 'APPROVED' })).status).toBe(403);
    expect((await post('t-dm1', { decision: 'APPROVED' }, 'nope')).status).toBe(404);
    expect(rpcCalls).toHaveLength(0);
  });
  it('maps the workflow rules from the database: not assigned (409) and assigned to someone else (403)', async () => {
    rpcError = 'NOT_ASSIGNED';
    const a = await post('t-dm1', { decision: 'APPROVED' });
    expect([a.status, a.body.errorCode]).toEqual([409, 'NOT_ASSIGNED']);
    rpcError = 'NOT_ASSIGNED_TO_YOU';
    const b = await post('t-dm1', { decision: 'APPROVED' });
    expect([b.status, b.body.errorCode]).toEqual([403, 'NOT_ASSIGNED_TO_YOU']);
  });
  it('returns 409 for an already-decided request and a generic 500 for unknown database errors', async () => {
    rpcError = 'ALREADY_DECIDED';
    expect((await post('t-dm1', { decision: 'APPROVED' })).status).toBe(409);
    rpcError = 'relation "secret_table" does not exist';
    const res = await post('t-dm1', { decision: 'APPROVED' });
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('secret_table');
  });
  it('requires authentication', async () => {
    expect((await request(app).post('/api/v1/irrigation-requests/r1/decision').send({ decision: 'APPROVED' })).status).toBe(401);
  });
  it('approves an electricity ticket without any water allocation (the 1 h placeholder is never used)', async () => {
    const res = await post('t-dm1', { decision: 'APPROVED' }, 'tkt_1');
    expect(res.status).toBe(200);
    expect(rpcCalls[0]).toMatchObject({ p_request_id: 'tkt_1', p_allocated_hours: null, p_allocated_volume: null });
  });
  it('rejects an unknown category filter and accepts the known ones on the list endpoint', async () => {
    const get = (q: string) => request(app).get(`/api/v1/irrigation-requests${q}`).set('Authorization', 'Bearer t-dm1');
    expect((await get('?category=bogus')).status).toBe(400);
    for (const q of ['?category=water', '?category=electricity', '?escalated=true']) expect((await get(q)).status).toBe(200);
  });
});

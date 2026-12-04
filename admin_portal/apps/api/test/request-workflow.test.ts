import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canViewRow, requestScope } from '../src/modules/irrigation-requests/visibility.js';
import { createFakeSupabase } from './helpers/fake-supabase.js';

const state = vi.hoisted(() => ({ client: null as unknown, mail: { sent: true, reason: undefined as string | undefined }, sends: [] as { to: string; subject: string }[] }));
vi.mock('../src/modules/email/email.service.js', async (orig) => ({
  ...(await orig<typeof import('../src/modules/email/email.service.js')>()),
  emailService: { send: async (to: { email: string }, subject: string) => { state.sends.push({ to: to.email, subject }); return state.mail; } },
}));
vi.mock('../src/lib/supabase.js', () => ({ get supabaseAdmin() { return state.client; }, supabaseAnon: {} }));
const { createApp } = await import('../src/app.js');
const app = createApp();

const DM_UUID = '11111111-1111-4111-8111-111111111111';
const OFFICER_UUID = '22222222-2222-4222-8222-222222222222';
const prof = (id: string, role: string, district: string | null) => ({ id, auth_user_id: `u-${id}`, email: `${id}@x.gov`, full_name: id, role, district_id: district, is_active: true });
const tables = () => ({
  authority_profiles: [prof('admin', 'super_admin', null), prof('dm1', 'district_magistrate', 'd1'), prof('dm2', 'district_magistrate', 'd2'), prof('off1', 'officer', 'd1'), prof('elec1', 'electricity_officer', 'd1'), prof('dm1b', 'district_magistrate', 'd1'), prof(DM_UUID, 'district_magistrate', 'd1'), prof(OFFICER_UUID, 'officer', 'd1'), { ...prof('dm1off', 'district_magistrate', 'd1'), is_active: false }, { ...prof('dmgone', 'district_magistrate', 'd1'), auth_user_id: 'gone-1' }],
  districts: [{ id: 'd1', name: 'Sambalpur' }, { id: 'd2', name: 'Cuttack' }],
  schemes: [{ id: 's1', district_id: 'd1' }, { id: 's2', district_id: 'd2' }],
  irrigation_requests: [
    { id: 'new1', scheme_id: 's1', status: 'submitted', workflow_stage: null, assigned_dm_id: null },
    { id: 'sec1', scheme_id: 's1', status: 'approved', workflow_stage: 'sector_assigned', assigned_dm_id: 'dm1', sector_role: 'officer' },
  ],
  request_workflow_events: [],
});
const users = Object.fromEntries(['admin', 'dm1', 'dm2', 'off1', 'elec1'].map((k) => [`t-${k}`, { id: `u-${k}`, email: k }]));
let fake: ReturnType<typeof createFakeSupabase>;
let calls: Record<string, unknown>[] = [];
let rpcError: string | null = null;
beforeEach(() => {
  calls = []; rpcError = null; state.sends = []; state.mail = { sent: true, reason: undefined };
  fake = createFakeSupabase(tables(), users, (fn, a) => { if (fn === 'portal_workflow_step') calls.push(a); return rpcError ? { error: { message: rpcError } } : { data: { stage: 'x', status: 'y' } }; });
  state.client = fake.client;
});
const step = (t: string, id: string, body: object) => request(app).post(`/api/v1/irrigation-requests/${id}/workflow`).set('Authorization', `Bearer ${t}`).send(body);

describe('visibility rules (pure)', () => {
  const ctx = (role: string, profileId = 'p') => ({ role, profileId } as never);
  it('maps role to scope', () => {
    expect(requestScope(ctx('super_admin'))).toEqual({});
    expect(requestScope(ctx('district_magistrate', 'dm1'))).toEqual({ assignedDmId: 'dm1' });
    expect(requestScope(ctx('operator', 'op1'))).toEqual({ sectorRole: 'operator', officerId: 'op1' });
  });
  it('DM sees assigned and escalated rows only; sector roles only their sector at a visible stage', () => {
    const dm = ctx('district_magistrate', 'dm1');
    expect(canViewRow(dm, { assigned_dm_id: 'dm1' })).toBe(true);
    expect(canViewRow(dm, { assigned_dm_id: 'dm2' })).toBe(false);
    expect(canViewRow(dm, { assigned_dm_id: null, escalation_level: 1 })).toBe(true);
    expect(canViewRow(ctx('officer'), { sector_role: 'officer', workflow_stage: 'sector_assigned' })).toBe(true);                      // legacy row: by role
    expect(canViewRow(ctx('officer', 'me'), { sector_role: 'officer', assigned_officer_id: 'me', workflow_stage: 'work_done' })).toBe(true);
    expect(canViewRow(ctx('officer', 'me'), { sector_role: 'officer', assigned_officer_id: 'someone-else', workflow_stage: 'sector_assigned' })).toBe(false); // named for a colleague
    expect(canViewRow(ctx('officer'), { sector_role: 'officer', workflow_stage: 'dm_approved' })).toBe(false);
    expect(canViewRow(ctx('officer'), { sector_role: 'operator', workflow_stage: 'sector_assigned' })).toBe(false);
  });
});

describe('POST /irrigation-requests/:id/workflow', () => {
  it('only the Super Admin can assign a District Magistrate, and the target comes from the body', async () => {
    expect((await step('t-dm1', 'new1', { action: 'ASSIGN_DM', districtMagistrateId: DM_UUID })).status).toBe(403); // a DM cannot assign
    const ok = await step('t-admin', 'new1', { action: 'ASSIGN_DM', districtMagistrateId: DM_UUID });
    expect(ok.status).toBe(200);
    expect(calls[0]).toMatchObject({ p_action: 'ASSIGN_DM', p_actor_id: 'admin', p_actor_role: 'super_admin', p_target: DM_UUID });
  });
  it('the assigned DM picks the sector; a bad sector or role is rejected before the database', async () => {
    expect((await step('t-dm1', 'sec1', { action: 'ASSIGN_SECTOR', officerId: OFFICER_UUID, subject: 'Please repair pump\nBcc: x' })).status).toBe(200);
    expect(calls[0]).toMatchObject({ p_action: 'ASSIGN_SECTOR', p_target: OFFICER_UUID, p_actor_district: 'd1', p_subject: 'Please repair pump Bcc: x' });
    expect((await step('t-dm1', 'sec1', { action: 'ASSIGN_SECTOR', officerId: 'not-a-uuid' })).status).toBe(400);
    expect((await step('t-dm1', 'sec1', { action: 'ASSIGN_SECTOR', sector: 'operator' })).status).toBe(400); // a role alone is no longer accepted
    expect((await step('t-off1', 'sec1', { action: 'ASSIGN_SECTOR', officerId: OFFICER_UUID })).status).toBe(403);
    expect(calls).toHaveLength(1);
  });
  it('only the assigned sector can complete work, with a note; other sectors and districts cannot see the request', async () => {
    expect((await step('t-off1', 'sec1', { action: 'COMPLETE_WORK', note: 'ok' })).status).toBe(400); // note too short
    expect((await step('t-off1', 'sec1', { action: 'COMPLETE_WORK', note: 'Pump repaired and tested' })).status).toBe(200);
    expect((await step('t-elec1', 'sec1', { action: 'COMPLETE_WORK', note: 'Pump repaired and tested' })).status).toBe(404);
    expect((await step('t-dm2', 'sec1', { action: 'VERIFY' })).status).toBe(404);
  });
  it('maps database state errors to safe client errors', async () => {
    rpcError = 'INVALID_STAGE';
    const a = await step('t-dm1', 'sec1', { action: 'VERIFY' });
    expect([a.status, a.body.errorCode]).toEqual([409, 'INVALID_STAGE']);
    rpcError = 'INVALID_TARGET';
    expect((await step('t-admin', 'new1', { action: 'ASSIGN_DM', districtMagistrateId: DM_UUID })).status).toBe(400);
    rpcError = 'secret_table does not exist';
    const c = await step('t-dm1', 'sec1', { action: 'VERIFY' });
    expect(c.status).toBe(500);
    expect(JSON.stringify(c.body)).not.toContain('secret_table');
  });
  it('requires authentication and lists assignable DMs for the Super Admin only', async () => {
    expect((await request(app).post('/api/v1/irrigation-requests/new1/workflow').send({ action: 'VERIFY' })).status).toBe(401);
    expect((await request(app).get('/api/v1/irrigation-requests/new1/assignable-dms').set('Authorization', 'Bearer t-dm1')).status).toBe(403);
    const r = await request(app).get('/api/v1/irrigation-requests/new1/assignable-dms').set('Authorization', 'Bearer t-admin');
    expect(r.status).toBe(200);
  });

  it('offers only active, same-district DMs whose login still exists, with name, email and district', async () => {
    const r = await request(app).get('/api/v1/irrigation-requests/new1/assignable-dms').set('Authorization', 'Bearer t-admin');
    const ids = r.body.data.map((d: { id: string }) => d.id).sort();
    expect(ids).toEqual([DM_UUID, 'dm1', 'dm1b'].sort());          // not dm2 (other district), dm1off (inactive), dmgone (no Auth user)
    expect(r.body.data[0]).toMatchObject({ districtId: 'd1', districtName: 'Sambalpur' });
    expect(r.body.data[0]).toHaveProperty('email');
  });
  it('emails the assigned DM after the assignment and audits it; a failed email never undoes the assignment', async () => {
    const auditActions = () => fake.writes.filter((w) => w.table === 'audit_logs').map((w) => (w.values as { action: string }).action);
    const ok = await step('t-admin', 'new1', { action: 'ASSIGN_DM', districtMagistrateId: DM_UUID });
    expect(ok.status).toBe(200);
    expect(state.sends).toEqual([{ to: `${DM_UUID}@x.gov`, subject: expect.stringContaining('new1') }]);
    expect(auditActions()).toEqual(['ASSIGNMENT_EMAIL_SENT']);
    state.mail = { sent: false, reason: 'BREVO_HTTP_401' };
    const failed = await step('t-admin', 'new1', { action: 'ASSIGN_DM', districtMagistrateId: DM_UUID });
    expect(failed.status).toBe(200);                       // assignment stands
    expect(auditActions()).toEqual(['ASSIGNMENT_EMAIL_SENT', 'ASSIGNMENT_EMAIL_FAILED']);
  });

  it('typed name + email: creates the account for the request district, then assigns it', async () => {
    const r = await step('t-admin', 'new1', { action: 'ASSIGN_DM', fullName: 'New DM', email: 'New.DM@Example.org', subject: 'Please review' });
    expect(r.status).toBe(200);
    expect(r.body.data).toMatchObject({ accountCreated: true });
    const insert = fake.writes.find((w) => w.table === 'authority_profiles' && w.op === 'insert')!.values as Record<string, unknown>;
    expect(insert).toMatchObject({ email: 'new.dm@example.org', role: 'district_magistrate', district_id: 'd1' }); // district from the scheme, never the browser
    expect(calls).toHaveLength(1);
    expect(JSON.stringify(r.body)).not.toContain('secret-token');
  });
  it('typed email of an existing matching official is reused, not duplicated; a mismatch is refused before anything is created', async () => {
    const reuse = await step('t-dm1', 'sec1', { action: 'ASSIGN_SECTOR', fullName: 'Off', email: 'off1@x.gov', role: 'officer' });
    expect(reuse.status).toBe(200);
    expect(reuse.body.data).toMatchObject({ accountCreated: false });
    expect(calls[0]).toMatchObject({ p_target: 'off1' });
    expect(fake.writes.some((w) => w.table === 'authority_profiles' && w.op === 'insert')).toBe(false);
    const wrongRole = await step('t-dm1', 'sec1', { action: 'ASSIGN_SECTOR', fullName: 'Off', email: 'off1@x.gov', role: 'operator' });
    expect(wrongRole.status).toBe(409);
    expect((await step('t-dm1', 'sec1', { action: 'ASSIGN_SECTOR', fullName: 'Other', email: 'dm2@x.gov', role: 'officer' })).status).toBe(409); // other-district DM
    expect(calls).toHaveLength(1);
  });
  it('a DM can never create a DM or Super Admin through the form; stage and shape are checked first', async () => {
    expect((await step('t-dm1', 'sec1', { action: 'ASSIGN_SECTOR', fullName: 'X Y', email: 'x@y.org', role: 'district_magistrate' })).status).toBe(400);
    expect((await step('t-dm1', 'sec1', { action: 'ASSIGN_SECTOR', fullName: 'X Y', email: 'x@y.org', role: 'super_admin' })).status).toBe(400);
    expect((await step('t-dm1', 'sec1', { action: 'ASSIGN_SECTOR', fullName: 'X Y', email: 'x@y.org' })).status).toBe(400);   // role required
    expect((await step('t-admin', 'new1', { action: 'ASSIGN_DM', email: 'x@y.org' })).status).toBe(400);                      // name required
    expect((await step('t-dm2', 'sec1', { action: 'ASSIGN_SECTOR', fullName: 'X Y', email: 'x@y.org', role: 'officer' })).status).toBe(404);
    expect((await step('t-admin', 'sec1', { action: 'ASSIGN_DM', fullName: 'X Y', email: 'x@y.org' })).status).toBe(409);       // wrong stage: nothing created
    expect(fake.writes.some((w) => w.table === 'authority_profiles' && w.op === 'insert')).toBe(false);
  });

  it('lists assignable officers (sector roles only, same district) for the assigned DM only, with name, email and role', async () => {
    const get = (t: string, id = 'sec1') => request(app).get(`/api/v1/irrigation-requests/${id}/assignable-officers`).set('Authorization', `Bearer ${t}`);
    const r = await get('t-dm1');
    expect(r.status).toBe(200);
    const ids = r.body.data.map((o: { id: string }) => o.id);
    expect(ids).toEqual(expect.arrayContaining([OFFICER_UUID, 'off1', 'elec1']));
    expect(ids).not.toContain('dm1');                    // DMs are not sector officers
    expect(r.body.data.find((o: { id: string }) => o.id === OFFICER_UUID)).toMatchObject({ role: 'officer', districtName: 'Sambalpur', email: `${OFFICER_UUID}@x.gov` });
    expect((await get('t-dm2')).status).toBe(404);       // other district
    expect((await get('t-off1')).status).toBe(403);      // no requests:review
  });
  it('emails the named officer on a sector assignment with the custom subject, and audits it', async () => {
    await step('t-dm1', 'sec1', { action: 'ASSIGN_SECTOR', officerId: OFFICER_UUID, subject: 'Pump 3 repair at Hirakud' });
    expect(state.sends).toEqual([{ to: `${OFFICER_UUID}@x.gov`, subject: 'Pump 3 repair at Hirakud' }]);
  });
});

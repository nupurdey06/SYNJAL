import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from './helpers/fake-supabase.js';

const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('../src/lib/supabase.js', () => ({ get supabaseAdmin() { return state.client; }, supabaseAnon: {} }));
const { createApp } = await import('../src/app.js');
const app = createApp();

const tables = () => ({
  authority_profiles: [
    { id: 'a-admin', auth_user_id: 'u-admin', full_name: 'A', role: 'super_admin', district_id: null, is_active: true },
    { id: 'a-dm1', auth_user_id: 'u-dm1', full_name: 'D1', role: 'district_magistrate', district_id: 'd1', is_active: true },
    { id: 'a-dm2', auth_user_id: 'u-dm2', full_name: 'D2', role: 'district_magistrate', district_id: 'd2', is_active: true },
    { id: 'a-mun', auth_user_id: 'u-mun', full_name: 'M', role: 'municipality', district_id: 'd1', is_active: true },
  ],
  schemes: [{ id: 's1', district_id: 'd1', discharge_capacity_lps: 10 }, { id: 's2', district_id: 'd2', discharge_capacity_lps: 10 }],
  pumps: [{ id: 'p1', scheme_id: 's1', name: 'P1', flow_rate_lps: 10, status: 'idle' }, { id: 'p2', scheme_id: 's1', name: 'P2', flow_rate_lps: 10, status: 'fault' }],
  irrigation_requests: [
    { id: 'r1', scheme_id: 's1', farmer_name: '=cmd()', crop_name: 'Rice', status: 'approved', urgency: 'urgent', submitted_at: '2026-12-01T00:00:00Z', reviewed_at: '2026-12-01T10:00:00Z', allocated_hours: 4, allocated_volume_litres: 100000, escalation_level: 1 },
    { id: 'r2', scheme_id: 's1', farmer_name: 'B', crop_name: 'Rice', status: 'rejected', urgency: 'routine', submitted_at: '2026-12-01T00:00:00Z', reviewed_at: '2026-12-01T20:00:00Z', allocated_hours: null, allocated_volume_litres: null, escalation_level: 0 },
    { id: 'tkt_9', scheme_id: 's1', farmer_name: 'T', crop_name: 'Power Outage', status: 'approved', urgency: 'urgent', submitted_at: '2026-12-01T00:00:00Z', reviewed_at: '2026-12-01T01:00:00Z', allocated_hours: null, allocated_volume_litres: null, escalation_level: 0, request_category: 'electricity' },
    { id: 'r3', scheme_id: 's2', farmer_name: 'Other', crop_name: 'Rice', status: 'approved', urgency: 'routine', submitted_at: '2026-12-01T00:00:00Z', reviewed_at: null, allocated_hours: 9, allocated_volume_litres: 1, escalation_level: 0 },
  ],
  water_energy_audits: [
    { scheme_id: 's1', water_pumped_litres: 1000, water_delivered_litres: 800, energy_consumed_kwh: 1, period_start: '2026-12-01', period_end: '2026-12-02' },
    { scheme_id: 's1', water_pumped_litres: 0, water_delivered_litres: 0, energy_consumed_kwh: 5, period_start: '2026-12-01', period_end: '2026-12-02' },
  ],
  audit_logs: [],
});
const users = Object.fromEntries(['admin', 'dm1', 'dm2', 'mun'].map((k) => [`t-${k}`, { id: `u-${k}`, email: k }]));
let fake: ReturnType<typeof createFakeSupabase>;
beforeEach(() => { fake = createFakeSupabase(tables(), users); state.client = fake.client; });
const get = (p: string, t: string) => request(app).get(`/api/v1${p}`).set('Authorization', `Bearer ${t}`);

describe('reports', () => {
  it('summarises only in-district data and never turns bad audits into numbers', async () => {
    const res = await get('/reports/summary', 't-dm1');
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.requests).toMatchObject({ total: 3, decided: 3, escalated: 1, byCategory: { water: 2, electricity: 1 } });
    expect(d.allocation).toMatchObject({ approvedRequests: 1, allocatedHours: 4 }); // the electricity ticket is not a water allocation
    expect(d.waterEnergy).toMatchObject({ audits: 1, skippedInvalidAudits: 1, lossPercent: 20, energyIntensityKwhPer1000L: 1 });
  });
  it('hides other districts and unauthorised roles', async () => {
    expect((await get('/reports/summary?schemeId=s2', 't-dm1')).body.data.requests.total).toBe(0);
    expect((await get('/reports/summary', 't-mun')).status).toBe(200);
    expect((await get('/reports/summary', 't-nobody')).status).toBe(401);
  });
  it('exports CSV neutralising formula injection, and audits the export', async () => {
    const res = await get('/reports/requests.csv', 't-dm1');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.text).toContain("'=cmd()");
    expect(res.text).not.toContain('Other');
    expect(fake.writes.some((w) => w.table === 'audit_logs' && w.op === 'insert')).toBe(true);
  });
});

describe('water allocation', () => {
  it('reports approved allocations against nameplate capacity, labelled as such', async () => {
    const d = (await get('/water-allocation/schemes/s1', 't-dm1')).body.data;
    expect(d).toMatchObject({ approvedRequests: 1, allocatedHours: 4, nameplateCapacityLitres: 144000, basis: 'APPROVED_ALLOCATIONS_AND_RATED_DISCHARGE' });
    expect((await get('/water-allocation/schemes/s1', 't-dm2')).status).toBe(404);
  });
});

describe('scheduler', () => {
  it('proposes using available pumps only, without writing', async () => {
    const res = await get('/scheduler/schemes/s1/proposal?date=2026-12-05', 't-dm1');
    expect(res.status).toBe(200);
    expect(res.body.data.pumps).toEqual([{ id: 'p1', name: 'P1' }]);
    expect(res.body.data.slots).toEqual([{ requestId: 'r1', pumpId: 'p1', startMinute: 360, endMinute: 600 }]);
    expect(res.body.data.basis).toBe('PROPOSED_FROM_APPROVED_REQUESTS');
    expect(fake.writes).toHaveLength(0);
  });
  it('validates the date, enforces jurisdiction and permissions', async () => {
    expect((await get('/scheduler/schemes/s1/proposal?date=tomorrow', 't-dm1')).status).toBe(400);
    expect((await get('/scheduler/schemes/s1/proposal?date=2026-12-05', 't-dm2')).status).toBe(404);
    expect((await get('/scheduler/schemes/s1/proposal?date=2026-12-05', 't-mun')).status).toBe(403);
  });
  it('saves a server-computed plan (client slots are ignored) and audits it', async () => {
    const res = await request(app).post('/api/v1/scheduler/schemes/s1/schedule').set('Authorization', 'Bearer t-dm1').send({ date: '2026-12-05', slots: [{ requestId: 'evil' }] });
    expect(res.status).toBe(201);
    const ins = fake.writes.find((w) => w.table === 'scheduled_pump_slots')!.values as { request_id: string }[];
    expect(ins.map((r) => r.request_id)).toEqual(['r1']);
    expect(fake.writes.some((w) => w.table === 'audit_logs')).toBe(true);
  });
});

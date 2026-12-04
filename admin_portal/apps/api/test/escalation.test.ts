import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeSupabase } from './helpers/fake-supabase.js';

const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('../src/lib/supabase.js', () => ({ get supabaseAdmin() { return state.client; }, supabaseAnon: {} }));
const { createApp } = await import('../src/app.js');
const { escalationService } = await import('../src/modules/escalation/escalation.service.js');

const NOW = new Date('2026-12-10T12:00:00Z');
const ago = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const row = (id: string, h: number, extra = {}) => ({ id, farmer_name: 'F', scheme_id: 's1', status: 'submitted', reviewed_at: null, submitted_at: ago(h), escalation_level: 0, ...extra });
let calls: { id: unknown; level: unknown }[];
let seen: Set<string>;

beforeEach(() => {
  calls = []; seen = new Set();
  state.client = createFakeSupabase({
    schemes: [{ id: 's1', district_id: 'd1' }],
    authority_profiles: [{ id: 'a1', auth_user_id: 'u-dm', email: 'dm@x.gov', full_name: 'DM', role: 'district_magistrate', district_id: 'd1', is_active: true }],
    irrigation_requests: [row('fresh', 1), row('l1', 6), row('l2', 50), row('done', 60, { reviewed_at: ago(2) }), row('already', 60, { escalation_level: 2 })],
    audit_logs: [],
  }, { 't-dm': { id: 'u-dm', email: 'dm@x' } }, (fn, a) => {
    if (fn !== 'portal_escalate_request') return { data: null };
    const key = `${a.p_request_id}:${a.p_level}`;
    calls.push({ id: a.p_request_id, level: a.p_level });
    if (seen.has(key)) return { data: { created: false } };
    seen.add(key);
    return { data: { created: true } };
  }).client;
});

describe('escalation worker', () => {
  it('escalates by the 5h / 48h thresholds and ignores fresh, reviewed and already-L2 requests', async () => {
    // fake does not apply the in/is/lte filters on dates for 'done'; reviewed_at filter is `is null`, so reviewed is excluded.
    const r = await escalationService.runOnce(NOW);
    expect(calls).toEqual([{ id: 'l1', level: 1 }, { id: 'l2', level: 1 }, { id: 'l2', level: 2 }]);
    expect(r.escalated).toBe(3);
  });
  it('is idempotent: a second pass creates nothing new', async () => {
    await escalationService.runOnce(NOW);
    const second = await escalationService.runOnce(NOW);
    expect(second.escalated).toBe(0);
  });
});

describe('GET /escalations', () => {
  it('requires auth', async () => {
    expect((await request(createApp()).get('/api/v1/escalations')).status).toBe(401);
  });
});

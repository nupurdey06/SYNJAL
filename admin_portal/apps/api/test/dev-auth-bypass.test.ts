import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEV_BYPASS_TOKEN,
  assertDevBypassSafe,
  isDevBypassActive,
  resolveDevBypass,
} from '../src/modules/auth/dev-auth-bypass.js';
import { createFakeSupabase } from './helpers/fake-supabase.js';

describe('dev auth bypass: pure rules', () => {
  const dev = { nodeEnv: 'development', flag: true };

  it('is active only for development + explicit flag', () => {
    expect(isDevBypassActive(dev)).toBe(true);
    expect(isDevBypassActive({ nodeEnv: 'development', flag: false })).toBe(false);
    expect(isDevBypassActive({ nodeEnv: 'production', flag: true })).toBe(false);
    expect(isDevBypassActive({ nodeEnv: 'test', flag: true })).toBe(false);
  });

  it('refuses to start when the flag is set in production', () => {
    expect(() => assertDevBypassSafe({ nodeEnv: 'production', flag: true })).toThrow(/production/);
    expect(() => assertDevBypassSafe({ nodeEnv: 'production', flag: false })).not.toThrow();
    expect(() => assertDevBypassSafe(dev)).not.toThrow();
  });

  it('never yields a context in production, whatever the token or address', () => {
    expect(resolveDevBypass({ nodeEnv: 'production', flag: true }, DEV_BYPASS_TOKEN, '127.0.0.1')).toBeNull();
  });

  it('requires the marker token and a loopback peer', () => {
    expect(resolveDevBypass(dev, 'some-other-token', '127.0.0.1')).toBeNull();
    expect(resolveDevBypass(dev, DEV_BYPASS_TOKEN, '203.0.113.9')).toBeNull();
    expect(resolveDevBypass(dev, DEV_BYPASS_TOKEN, undefined)).toBeNull();
    const ctx = resolveDevBypass(dev, DEV_BYPASS_TOKEN, '::1');
    expect(ctx).toMatchObject({ role: 'super_admin', fullName: 'Development Super Admin', districtId: null, devBypass: true });
    expect(ctx?.permissions.has('audit_logs:read')).toBe(true);
  });
});

/** Loads a fresh app with explicit env so module-level config is re-evaluated. */
async function loadApp(env: Record<string, string>, tables: Record<string, Record<string, unknown>[]> = {}) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  const fake = createFakeSupabase(tables, { 'real-token': { id: 'u-real', email: 'r@x' } });
  vi.doMock('../src/lib/supabase.js', () => ({ supabaseAdmin: fake.client, supabaseAnon: {} }));
  const { createApp } = await import('../src/app.js');
  return { app: createApp(), fake };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.doUnmock('../src/lib/supabase.js');
});

const me = (app: Parameters<typeof request>[0], token: string) =>
  request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);

describe('dev auth bypass: HTTP behaviour', () => {
  it('flag off (default): the marker token is rejected like any invalid token', async () => {
    const { app } = await loadApp({ NODE_ENV: 'development', ENABLE_DEV_AUTH_BYPASS: 'false' });
    const res = await me(app, DEV_BYPASS_TOKEN);
    expect(res.status).toBe(401);
    expect(res.body.errorCode).toBe('INVALID_TOKEN');
  });

  it('flag on but NODE_ENV=test: still rejected', async () => {
    const { app } = await loadApp({ NODE_ENV: 'test', ENABLE_DEV_AUTH_BYPASS: 'true' });
    expect((await me(app, DEV_BYPASS_TOKEN)).status).toBe(401);
  });

  it('flag on in production: the API refuses to boot', async () => {
    await expect(loadApp({ NODE_ENV: 'production', ENABLE_DEV_AUTH_BYPASS: 'true' })).rejects.toThrow(/ENABLE_DEV_AUTH_BYPASS/);
  });

  it('development + flag: marker token yields the server-built mock Super Admin', async () => {
    const { app } = await loadApp({ NODE_ENV: 'development', ENABLE_DEV_AUTH_BYPASS: 'true' });
    const res = await me(app, DEV_BYPASS_TOKEN);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ role: 'super_admin', fullName: 'Development Super Admin', districtId: null });
  });

  it('client-supplied role / user headers are ignored and never grant access', async () => {
    const { app } = await loadApp({ NODE_ENV: 'development', ENABLE_DEV_AUTH_BYPASS: 'true' });
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer wrong-token')
      .set('X-User-Role', 'super_admin')
      .set('X-User-Id', 'anything');
    expect(res.status).toBe(401);
  });

  it('with the bypass on, real Supabase tokens still go through real verification', async () => {
    const profiles = [{ id: 'p', auth_user_id: 'u-real', email: 'r@x', full_name: 'Real DM', role: 'district_magistrate', district_id: 'd1', is_active: true }];
    const { app } = await loadApp({ NODE_ENV: 'development', ENABLE_DEV_AUTH_BYPASS: 'true' }, { authority_profiles: profiles });
    const res = await me(app, 'real-token');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ role: 'district_magistrate', districtId: 'd1' });
  });

  it('mock user never writes to the database (no audit row on farmer view)', async () => {
    const farmer = { farmer_id: 'F1', district_id: 'd1', is_active: true };
    const { app, fake } = await loadApp({ NODE_ENV: 'development', ENABLE_DEV_AUTH_BYPASS: 'true' }, { farmer_profiles: [farmer] });
    await request(app).get('/api/v1/farmers/F1').set('Authorization', `Bearer ${DEV_BYPASS_TOKEN}`);
    expect(fake.writes).toHaveLength(0);
  });
});

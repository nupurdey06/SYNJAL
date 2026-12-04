import { readFileSync } from 'node:fs';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { buildOpenApiSpec, operations } from '../src/docs/openapi.js';

vi.mock('../src/lib/supabase.js', () => ({ supabaseAdmin: {}, supabaseAnon: {} }));
const { createApp } = await import('../src/app.js');
const app = createApp();

/** Pulls `router.get('/path'` style registrations out of a routes file. */
function declared(file: string, prefix: string): string[] {
  const src = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
  return [...src.matchAll(/Router\.(get|post|put|patch|delete)\(\s*'([^']*)'/g)].map((m) => `${m[1]} ${prefix}${m[2]}`.replace(/\/$/, '') .replace(/:(\w+)/g, '{$1}'));
}

describe('OpenAPI spec', () => {
  it('is served as JSON in non-production', async () => {
    const res = await request(app).get('/api/v1/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(Object.keys(res.body.paths).length).toBeGreaterThan(10);
  });

  it('documents every route declared in the routers (add new routes to src/docs/openapi.ts)', () => {
    const documented = new Set(operations.map((o) => `${o.method} ${o.path}`));
    const routes = [
      ...declared('modules/catalog.routes.ts', ''),
      ...declared('modules/auth/auth.routes.ts', '/auth'),
      ...declared('modules/health/health.routes.ts', '/health'),
    ];
    expect(routes.length).toBeGreaterThan(10);
    for (const r of routes) expect(documented, `undocumented route: ${r}`).toContain(r);
  });

  it('only documents routes that exist (never 404)', async () => {
    for (const op of operations) {
      const url = `/api/v1${op.path.replace('{id}', 'x')}`;
      const res = await request(app)[op.method](url);
      // 401 for protected routes without a token; 404 would mean the documented route is missing.
      expect(res.body.errorCode, `${op.method} ${op.path}`).not.toBe('NOT_FOUND');
    }
  });

  it('marks protected routes with bearer security and public health routes without', () => {
    const spec = buildOpenApiSpec() as { paths: Record<string, Record<string, { security?: unknown }>> };
    expect(spec.paths['/farmers']?.get?.security).toBeDefined();
    expect(spec.paths['/health']?.get?.security).toBeUndefined();
  });
});

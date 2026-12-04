import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

const app = createApp();

describe('GET /api/v1/health', () => {
  it('returns the success envelope and a correlation id', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.headers['x-correlation-id']).toBeTruthy();
  });

  it('echoes a valid incoming correlation id', async () => {
    const res = await request(app).get('/api/v1/health').set('x-correlation-id', 'abc12345-test');
    expect(res.headers['x-correlation-id']).toBe('abc12345-test');
  });
});

describe('error handling', () => {
  it('returns the standard error envelope for unknown routes', async () => {
    const res = await request(app).get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ success: false, statusCode: 404, errorCode: 'NOT_FOUND' });
    expect(res.body.correlationId).toBeTruthy();
  });

  it('returns INVALID_JSON for malformed bodies without leaking internals', async () => {
    const res = await request(app).post('/api/v1/health').set('content-type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe('INVALID_JSON');
  });
});

describe('GET /api/v1/health/live', () => {
  it('is a liveness alias of /health', async () => {
    const res = await request(app).get('/api/v1/health/live');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ok');
  });
});

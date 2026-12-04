import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { operations } from '../src/docs/openapi.js';

const doc = readFileSync(new URL('../../../docs/ENDPOINTS.md', import.meta.url), 'utf8');

describe('docs/ENDPOINTS.md', () => {
  it.each(operations.map((o) => [o.method.toUpperCase(), o.path] as const))('documents %s %s', (method, path) => {
    expect(doc).toContain(`| ${method} | \`${path}\``);
  });
});

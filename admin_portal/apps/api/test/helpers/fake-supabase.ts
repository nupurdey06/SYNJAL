import { vi } from 'vitest';

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

/** In-memory stand-in for the PostgREST builder: supports the subset of filters the repositories use. */
export function createFakeSupabase(tables: Tables, users: Record<string, { id: string; email: string }> = {}, rpcImpl?: (fn: string, args: Record<string, unknown>) => { data?: unknown; error?: { message: string } }) {
  const writes: { table: string; op: string; values: unknown }[] = [];

  function from(table: string) {
    let rows = [...(tables[table] ?? [])];
    let wantCount = false;
    let single: 'maybe' | 'one' | null = null;
    let window: [number, number] | null = null;
    const b = {
      select(_cols?: string, opts?: { count?: string; head?: boolean }) { wantCount = opts?.count === 'exact'; return b; },
      eq(col: string, v: unknown) { rows = rows.filter((r) => r[col] === v); return b; },
      in(col: string, vs: unknown[]) { rows = rows.filter((r) => vs.includes(r[col])); return b; },
      gte(col: string, v: string) { rows = rows.filter((r) => String(r[col]) >= v); return b; },
      lte(col: string, v: string) { rows = rows.filter((r) => String(r[col]) <= v); return b; },
      or() { return b; },
      is(col: string, v: unknown) { rows = rows.filter((r) => (r[col] ?? null) === v); return b; },
      ilike(col: string, v: string) { rows = rows.filter((r) => String(r[col] ?? '').toLowerCase() === v.toLowerCase()); return b; },
      gt(col: string, v: number) { rows = rows.filter((r) => Number(r[col] ?? 0) > v); return b; },
      order() { return b; },
      limit(n: number) { rows = rows.slice(0, n); return b; },
      range(from: number, to: number) { window = [from, to]; return b; },
      maybeSingle() { single = 'maybe'; return b; },
      single() { single = 'one'; return b; },
      insert(values: unknown) { writes.push({ table, op: 'insert', values }); return b; },
      update(values: unknown) { writes.push({ table, op: 'update', values }); return b; },
      then(resolve: (v: unknown) => unknown) {
        const total = rows.length;
        const page = window ? rows.slice(window[0], window[1] + 1) : rows;
        const result = single
          ? { data: page[0] ?? null, error: single === 'one' && !page[0] ? { message: 'not found' } : null }
          : { data: page, error: null, count: wantCount ? total : null };
        return Promise.resolve(result).then(resolve);
      },
    };
    return b;
  }

  const client = {
    from: vi.fn(from),
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => { const r = rpcImpl?.(fn, args) ?? { data: null }; return { data: r.data ?? null, error: r.error ?? null }; }),
    auth: {
      admin: {
        generateLink: vi.fn(async (a: { email: string }) => ({ data: { user: { id: `auth-${a.email}` }, properties: { action_link: 'https://link.example/secret-token' } }, error: null })),
        deleteUser: vi.fn(async () => ({ error: null })),
        getUserById: vi.fn(async (id: string) => (id.startsWith('gone') ? { data: { user: null }, error: { status: 404, message: 'not found' } } : { data: { user: { id } }, error: null })),
      },
      getUser: vi.fn(async (token: string) => {
        const user = users[token];
        return user ? { data: { user }, error: null } : { data: { user: null }, error: { message: 'bad token' } };
      }),
    },
  };
  return { client, writes };
}

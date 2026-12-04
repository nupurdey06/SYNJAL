import { supabaseAdmin } from '../../lib/supabase.js';
import type { AuthContext } from '../auth/auth.types.js';
import { schemesRepository } from '../schemes/schemes.repository.js';

type Filter = { col: string; eq: string } | { col: string; in: string[] } | { col: string; isNull: true } | { col: string; gt: number };

async function countRows(table: string, filters: Filter[]): Promise<number> {
  let q = supabaseAdmin.from(table).select('id', { count: 'exact', head: true });
  for (const f of filters) {
    if ('eq' in f) q = q.eq(f.col, f.eq);
    else if ('in' in f) q = q.in(f.col, f.in);
    else if ('gt' in f) q = q.gt(f.col, f.gt);
    else q = q.is(f.col, null);
  }
  const { count, error } = await q;
  if (error) throw error;
  return count ?? 0;
}

/** Counts of real stored records only, scoped to the caller's district. */
export const dashboardService = {
  async summary(ctx: AuthContext) {
    const d = ctx.districtId;
    const schemeIds = await schemesRepository.idsInDistrict(d);
    const byDistrict: Filter[] = d ? [{ col: 'district_id', eq: d }] : [];
    const byScheme: Filter[] = schemeIds ? [{ col: 'scheme_id', in: schemeIds }] : [];
    const noSchemes = schemeIds !== null && schemeIds.length === 0;
    const scoped = (table: string, extra: Filter[] = []) => (noSchemes ? Promise.resolve(0) : countRows(table, [...byScheme, ...extra]));

    const [farmers, schemes, pumps, requests, awaiting] = await Promise.all([
      countRows('farmer_profiles', byDistrict),
      countRows('schemes', byDistrict),
      scoped('pumps'),
      scoped('irrigation_requests'),
      // "Pending" depends on the mobile app's unverified status vocabulary, so this is reported as
      // "not yet reviewed" (no reviewed_at) rather than by status string.
      scoped('irrigation_requests', [{ col: 'reviewed_at', isNull: true }]),
    ]);
    return { scope: d ? 'district' : 'all', farmers, schemes, pumps, requests, requestsAwaitingReview: awaiting };
  },

  /**
   * Per-district rollup for the Super Admin dashboard. Guarded by `dashboard:system` at the route; counts only,
   * computed in the database (head/count queries), never by shipping tables to the browser.
   */
  async districts() {
    const [{ data: districts, error: e1 }, { data: schemes, error: e2 }] = await Promise.all([
      supabaseAdmin.from('districts').select('id, name'),
      supabaseAdmin.from('schemes').select('id, district_id'),
    ]);
    if (e1) throw e1;
    if (e2) throw e2;
    const idsByDistrict = new Map<string, string[]>();
    for (const s of (schemes ?? []) as { id: string; district_id: string | null }[]) {
      if (s.district_id) idsByDistrict.set(s.district_id, [...(idsByDistrict.get(s.district_id) ?? []), s.id]);
    }
    const OPEN = ['submitted', 'under_review'];
    const rows = await Promise.all(((districts ?? []) as { id: string; name: string }[]).map(async (d) => {
      const ids = idsByDistrict.get(d.id) ?? [];
      const req = (extra: Filter[] = []) => (ids.length === 0 ? Promise.resolve(0) : countRows('irrigation_requests', [{ col: 'scheme_id', in: ids }, ...extra]));
      const [farmers, pumps, requests, open, escalatedL1, escalatedL2] = await Promise.all([
        countRows('farmer_profiles', [{ col: 'district_id', eq: d.id }]),
        ids.length === 0 ? Promise.resolve(0) : countRows('pumps', [{ col: 'scheme_id', in: ids }]),
        req(),
        req([{ col: 'status', in: OPEN }]),
        req([{ col: 'escalation_level', eq: '1' }]),
        req([{ col: 'escalation_level', gt: 1 }]),
      ]);
      return { districtId: d.id, name: d.name, schemes: ids.length, pumps, farmers, requests, openRequests: open, escalatedL1, escalatedL2 };
    }));
    const sum = (k: 'schemes' | 'pumps' | 'farmers' | 'requests' | 'openRequests' | 'escalatedL1' | 'escalatedL2') => rows.reduce((t, r) => t + r[k], 0);
    return {
      basis: 'STORED_RECORDS',
      totals: { districts: rows.length, schemes: sum('schemes'), pumps: sum('pumps'), farmers: sum('farmers'), requests: sum('requests'), openRequests: sum('openRequests'), escalatedL1: sum('escalatedL1'), escalatedL2: sum('escalatedL2') },
      districts: rows.sort((a, b) => b.openRequests - a.openRequests || a.name.localeCompare(b.name)),
    };
  },
};

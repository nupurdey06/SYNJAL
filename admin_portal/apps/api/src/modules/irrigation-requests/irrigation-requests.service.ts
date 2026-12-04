import { supabaseAdmin } from '../../lib/supabase.js';
import { farmersRepository } from '../farmers/farmers.repository.js';
import { AppError } from '../../common/errors/app-error.js';
import { canAccessDistrict } from '../../common/auth/guards.js';
import { rangeFor, toMeta } from '../../common/http/pagination.js';
import type { AuthContext } from '../auth/auth.types.js';
import { schemesRepository } from '../schemes/schemes.repository.js';
import { canViewRow, requestScope } from './visibility.js';
import { requestsRepository } from './irrigation-requests.repository.js';

export interface RequestFilters { status?: string; category?: 'water' | 'electricity'; escalated?: boolean; stage?: string; schemeId?: string; from?: string; to?: string; page: number; limit: number }

/**
 * Where the request is: the district comes from its scheme (the same value the assignment uses). Village, block and the farmer's postal
 * address are only returned to roles that assign or decide requests; field staff do not get a farmer's address from this endpoint.
 */
async function locationOf(ctx: AuthContext, farmerId: string | null, districtId: string | null) {
  const { data: d } = districtId ? await supabaseAdmin.from('districts').select('name').eq('id', districtId).maybeSingle() : { data: null };
  const out: { district: string | null; block: string | null; village: string | null; address: string | null } = { district: (d as { name: string } | null)?.name ?? null, block: null, village: null, address: null };
  if (!farmerId || !(ctx.permissions.has('requests:assign') || ctx.permissions.has('requests:review'))) return out;
  const f = await farmersRepository.findByFarmerId(farmerId).catch(() => null);
  return f ? { ...out, block: f.block_name, village: f.village, address: f.address } : out;
}

export const requestsService = {
  /** Requests carry no district of their own; jurisdiction is derived through the request's scheme. */
  async list(ctx: AuthContext, f: RequestFilters) {
    const schemeIds = await schemesRepository.idsInDistrict(ctx.districtId);
    if (schemeIds && (schemeIds.length === 0 || (f.schemeId && !schemeIds.includes(f.schemeId)))) {
      return { data: [], meta: toMeta(f, 0) };
    }
    const { rows, total } = await requestsRepository.list({ schemeIds, ...f, scope: requestScope(ctx) }, rangeFor(f));
    return { data: rows, meta: toMeta(f, total) };
  },

  async detail(ctx: AuthContext, id: string) {
    const row = await requestsRepository.findById(id);
    const scheme = row?.scheme_id ? await schemesRepository.findById(row.scheme_id) : null;
    if (!row || !canAccessDistrict(ctx, scheme?.district_id) || !canViewRow(ctx, row)) throw AppError.notFound('Request not found');
    return { ...row, scheme: scheme && { id: scheme.id, name: scheme.name, code: scheme.code }, location: await locationOf(ctx, row.farmer_id, scheme?.district_id ?? null), events: await requestsRepository.events(id) };
  },
};
import { AppError } from '../../common/errors/app-error.js';
import { canAccessDistrict } from '../../common/auth/guards.js';
import { rangeFor, toMeta } from '../../common/http/pagination.js';
import type { AuthContext } from '../auth/auth.types.js';
import { schemesRepository } from '../schemes/schemes.repository.js';
import { pumpsRepository } from './pumps.repository.js';

/** The pump's district comes from its scheme; a pump with no resolvable scheme is only visible unrestricted. */
async function assertPumpAccess(ctx: AuthContext, schemeId: string | null) {
  const scheme = schemeId ? await schemesRepository.findById(schemeId) : null;
  if (!canAccessDistrict(ctx, scheme?.district_id)) throw AppError.notFound('Pump not found');
}

export const pumpsService = {
  async list(ctx: AuthContext, page: { page: number; limit: number }) {
    const schemeIds = await schemesRepository.idsInDistrict(ctx.districtId);
    if (schemeIds && schemeIds.length === 0) return { data: [], meta: toMeta(page, 0) };
    const { rows, total } = await pumpsRepository.list(schemeIds, rangeFor(page));
    return { data: rows, meta: toMeta(page, total) };
  },

  async detail(ctx: AuthContext, pumpId: string) {
    const pump = await pumpsRepository.findById(pumpId);
    if (!pump) throw AppError.notFound('Pump not found');
    await assertPumpAccess(ctx, pump.scheme_id);
    return pump;
  },

  async telemetry(ctx: AuthContext, pumpId: string, limit: number) {
    const pump = await pumpsRepository.findById(pumpId);
    if (!pump) throw AppError.notFound('Pump not found');
    await assertPumpAccess(ctx, pump.scheme_id);
    const rows = await pumpsRepository.latestTelemetry(pumpId, limit);
    // is_simulated is nullable: null means the source was not recorded, which must not be shown as measured.
    return {
      pump,
      readings: rows.map((r) => ({ ...r, dataOrigin: r.is_simulated === true ? 'SIMULATED' : r.is_simulated === false ? 'MEASURED' : 'UNSPECIFIED' })),
    };
  },
};

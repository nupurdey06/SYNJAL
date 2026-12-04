import { AppError } from '../../common/errors/app-error.js';
import { canAccessDistrict } from '../../common/auth/guards.js';
import { rangeFor, toMeta } from '../../common/http/pagination.js';
import type { AuthContext } from '../auth/auth.types.js';
import { pumpsRepository } from '../pumps/pumps.repository.js';
import { schemesRepository } from './schemes.repository.js';

export const schemesService = {
  async list(ctx: AuthContext, page: { page: number; limit: number }) {
    const { rows, total } = await schemesRepository.list(ctx.districtId, rangeFor(page));
    return { data: rows, meta: toMeta(page, total) };
  },

  async detail(ctx: AuthContext, id: string) {
    const scheme = await schemesRepository.findById(id);
    // Same response whether it is missing or out of jurisdiction, so existence is not leaked.
    if (!scheme || !canAccessDistrict(ctx, scheme.district_id)) throw AppError.notFound('Scheme not found');
    const pumps = await pumpsRepository.listByScheme(id);
    return { ...scheme, pumps };
  },
};

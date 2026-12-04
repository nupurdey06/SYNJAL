import { rangeFor, toMeta } from '../../common/http/pagination.js';
import type { AuthContext } from '../auth/auth.types.js';
import { auditLogsRepository } from './audit-logs.repository.js';

export const auditLogsService = {
  /** Scope comes from the verified identity: super admin = everything, district magistrate = own district, anyone else = own actions. */
  async list(ctx: AuthContext, f: { action?: string; actorUserId?: string; from?: string; to?: string; page: number; limit: number }) {
    const scope = ctx.role === 'super_admin' ? {} : ctx.role === 'district_magistrate' ? { districtId: ctx.districtId ?? '' } : { actorAuthorityId: ctx.profileId };
    const { rows, total } = await auditLogsRepository.list({ ...f, ...scope }, rangeFor(f));
    return { data: rows, meta: toMeta(f, total) };
  },
};

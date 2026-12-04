import { AppError } from '../../common/errors/app-error.js';
import { canAccessDistrict } from '../../common/auth/guards.js';
import { rangeFor, toMeta } from '../../common/http/pagination.js';
import type { AuthContext } from '../auth/auth.types.js';
import { auditLogsRepository } from '../audit-logs/audit-logs.repository.js';
import { farmersRepository } from './farmers.repository.js';

const maskMobile = (m: string | undefined) => (m && m.length > 4 ? `${'•'.repeat(m.length - 4)}${m.slice(-4)}` : m);

export const farmersService = {
  async search(ctx: AuthContext, f: { q?: string; status?: string; page: number; limit: number }) {
    const { rows, total } = await farmersRepository.search({ districtId: ctx.districtId, q: f.q, status: f.status }, rangeFor(f));
    // The list shows only a masked mobile; full contact details are available on the audited detail view.
    return { data: rows.map((r) => ({ ...r, mobile: maskMobile(r.mobile) })), meta: toMeta(f, total) };
  },

  /** Jurisdiction is enforced first, then the view is audited. If the audit write fails the data is NOT returned. */
  async detail(ctx: AuthContext, farmerId: string, audit: { correlationId: string; ip?: string }) {
    const farmer = await farmersRepository.findByFarmerId(farmerId);
    if (!farmer || !canAccessDistrict(ctx, farmer.district_id)) throw AppError.notFound('Farmer not found');

    // The dev-only mock user has no real identity; never write its actions to the shared database.
    if (!ctx.devBypass) await auditLogsRepository.append({
      actorUserId: ctx.profileId,
      actorRole: ctx.role,
      actorName: ctx.fullName,
      action: 'VIEWED_FARMER_PROFILE',
      targetEntity: 'farmer_profile',
      targetId: farmer.farmer_id,
      districtId: farmer.district_id,
      details: { correlationId: audit.correlationId, ip: audit.ip ?? null },
    });

    const [farms, crops, requests] = await Promise.all([
      farmersRepository.farms(farmer.farmer_id),
      farmersRepository.crops(farmer.farmer_id),
      farmersRepository.requests(farmer.farmer_id),
    ]);
    return { farmer, farms, crops, requests };
  },
};

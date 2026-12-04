import { AppError } from '../../common/errors/app-error.js';
import { canAccessDistrict } from '../../common/auth/guards.js';
import { supabaseAdmin } from '../../lib/supabase.js';
import type { AuthContext } from '../auth/auth.types.js';
import { schemesRepository } from '../schemes/schemes.repository.js';

/**
 * Allocation overview derived ONLY from human decisions already stored on irrigation_requests.
 * Capacity is the scheme's rated discharge x allocated hours: a nameplate figure, labelled as such, not a measurement.
 */
export const waterAllocationService = {
  async forScheme(ctx: AuthContext, schemeId: string, f: { from?: string; to?: string }) {
    const scheme = await schemesRepository.findById(schemeId);
    if (!scheme || !canAccessDistrict(ctx, scheme.district_id)) throw AppError.notFound('Scheme not found');
    let q = supabaseAdmin.from('irrigation_requests').select('id, allocated_hours, allocated_volume_litres, reviewed_at, request_category').eq('scheme_id', schemeId).eq('status', 'approved').limit(5000);
    if (f.from) q = q.gte('reviewed_at', f.from);
    if (f.to) q = q.lte('reviewed_at', f.to);
    const { data, error } = await q;
    if (error) throw error;
    const rows = ((data ?? []) as { allocated_hours: number | null; allocated_volume_litres: number | null; request_category?: string | null }[]).filter((r) => r.request_category !== 'electricity');
    const hours = rows.reduce((s, r) => s + Number(r.allocated_hours ?? 0), 0);
    const litres = rows.reduce((s, r) => s + Number(r.allocated_volume_litres ?? 0), 0);
    const nameplate = Number(scheme.discharge_capacity_lps) > 0 ? Number(scheme.discharge_capacity_lps) * 3600 * hours : null;
    return {
      schemeId, approvedRequests: rows.length, allocatedHours: hours, allocatedVolumeLitres: litres,
      nameplateCapacityLitres: nameplate, basis: 'APPROVED_ALLOCATIONS_AND_RATED_DISCHARGE',
      allocatedShareOfNameplate: nameplate && nameplate > 0 ? litres / nameplate : null,
    };
  },
};

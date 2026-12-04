import { AppError } from '../../common/errors/app-error.js';
import { canAccessDistrict } from '../../common/auth/guards.js';
import type { AuthContext } from '../auth/auth.types.js';
import { requestsRepository } from '../irrigation-requests/irrigation-requests.repository.js';
import { canViewRow } from '../irrigation-requests/visibility.js';
import { schemesRepository } from '../schemes/schemes.repository.js';
import { requestReviewsRepository } from './request-reviews.repository.js';
import type { DecisionInput } from './request-reviews.schemas.js';

export const requestReviewsService = {
  async decide(ctx: AuthContext, requestId: string, input: DecisionInput, meta: { ip?: string; correlationId: string }) {
    // The dev-only mock user has no database identity; it must never write to the shared database.
    if (ctx.devBypass) throw AppError.forbidden('Decisions are disabled for the development bypass user', 'DEV_BYPASS_READ_ONLY');

    // Jurisdiction first (404 hides existence from other districts), via the request's scheme.
    const row = await requestsRepository.findById(requestId);
    const scheme = row?.scheme_id ? await schemesRepository.findById(row.scheme_id) : null;
    if (!row || !canAccessDistrict(ctx, scheme?.district_id) || !canViewRow(ctx, row)) throw AppError.notFound('Request not found');

    const approved = input.decision === 'APPROVED';
    // Electricity tickets store placeholders (1 h, 0 L); they never carry a water allocation.
    const ticket = row.request_category === 'electricity';
    const allocatedHours = approved && !ticket ? (input.allocatedHours ?? row.requested_hours) : null;
    const allocatedVolume = approved && !ticket ? (input.allocatedVolumeLitres ?? row.estimated_volume_litres) : null;
    if (approved && !ticket && !(Number(allocatedHours) > 0 && Number(allocatedVolume) > 0)) {
      throw AppError.badRequest('Allocation must be positive; the request has no usable hours/volume to default from', 'INVALID_ALLOCATION');
    }

    return requestReviewsRepository.decide({
      requestId, decision: input.decision, authorityId: ctx.profileId, authorityName: ctx.fullName, role: ctx.role,
      reason: input.decision === 'REJECTED' ? input.reason : approved ? (input.remarks ?? null) : null,
      note: input.decision === 'REVIEWED_NO_CHANGE' ? (input.note ?? null) : null,
      allocatedHours, allocatedVolumeLitres: allocatedVolume, ip: meta.ip ?? null, correlationId: meta.correlationId,
    });
  },
};

import { AppError } from '../../common/errors/app-error.js';
import { supabaseAdmin } from '../../lib/supabase.js';

export interface DecisionParams {
  requestId: string; decision: string; authorityId: string; authorityName: string; role: string;
  reason: string | null; note: string | null; allocatedHours: number | null; allocatedVolumeLitres: number | null;
  ip: string | null; correlationId: string;
}

/**
 * Calls the SQL function `portal_decide_request`, which performs every write (request update, review row,
 * farmer notification, audit row) in ONE database transaction and rejects an already-decided request.
 */
export const requestReviewsRepository = {
  async decide(p: DecisionParams): Promise<{ status: string }> {
    const { data, error } = await supabaseAdmin.rpc('portal_decide_request', {
      p_request_id: p.requestId, p_decision: p.decision, p_authority_id: p.authorityId, p_authority_name: p.authorityName,
      p_role: p.role, p_reason: p.reason, p_note: p.note, p_allocated_hours: p.allocatedHours,
      p_allocated_volume: p.allocatedVolumeLitres, p_ip: p.ip, p_correlation_id: p.correlationId,
    });
    if (error) {
      if (error.message.includes('REQUEST_NOT_FOUND')) throw AppError.notFound('Request not found');
      if (error.message.includes('ALREADY_DECIDED')) throw AppError.conflict('This request has already been decided', 'ALREADY_DECIDED');
      if (error.message.includes('NOT_ASSIGNED_TO_YOU')) throw AppError.forbidden('This request is assigned to another District Magistrate', 'NOT_ASSIGNED_TO_YOU');
      if (error.message.includes('NOT_ASSIGNED')) throw AppError.conflict('A Super Admin must assign this request to a District Magistrate first', 'NOT_ASSIGNED');
      throw error; // unknown DB error: the error handler turns it into a generic 500
    }
    return data as { status: string };
  },
};

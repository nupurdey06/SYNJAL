import type { AuthContext } from '../auth/auth.types.js';

/** Stages at which a sector (a role) can see and work on a request. */
export const SECTOR_VISIBLE_STAGES = ['sector_assigned', 'work_done', 'resolved'] as const;
export const SECTOR_ROLES = ['municipality', 'contractor', 'officer', 'electricity_officer', 'operator'] as const;

export interface RequestScope {
  /** Restrict to requests assigned to this District Magistrate (OR already escalated, so escalations stay visible). */
  assignedDmId?: string;
  /** Restrict to requests handed to this sector at a visible stage: to this named officer, or (legacy rows with no named officer) to their role. */
  sectorRole?: string;
  officerId?: string;
}

/**
 * Who sees which requests (district limits are applied separately through the scheme):
 *   super_admin  -> all
 *   district_magistrate -> assigned to them, plus escalated ones in their district (so an escalation can be seen)
 *   every other role -> only requests the DM handed to them by name (or, for rows without a named officer, to their role)
 */
export function requestScope(ctx: AuthContext): RequestScope {
  if (ctx.role === 'super_admin') return {};
  if (ctx.role === 'district_magistrate') return { assignedDmId: ctx.profileId };
  return { sectorRole: ctx.role, officerId: ctx.profileId };
}

export interface ScopedRow { assigned_officer_id?: string | null; assigned_dm_id?: string | null; escalation_level?: number | null; sector_role?: string | null; workflow_stage?: string | null }

/** Row-level twin of requestScope, for single-record access. */
export function canViewRow(ctx: AuthContext, row: ScopedRow): boolean {
  const s = requestScope(ctx);
  if (s.assignedDmId) return row.assigned_dm_id === s.assignedDmId || (row.escalation_level ?? 0) > 0;
  if (s.sectorRole) {
    const mine = row.assigned_officer_id ? row.assigned_officer_id === s.officerId : row.sector_role === s.sectorRole;
    return mine && (SECTOR_VISIBLE_STAGES as readonly string[]).includes(row.workflow_stage ?? '');
  }
  return true;
}

import type { Permission, Role } from './permissions.js';

/** Trusted identity, built server-side from a verified token plus the database. Never from client input. */
export interface AuthContext {
  authUserId: string;
  profileId: string;
  email: string | null;
  fullName: string;
  role: Role;
  permissions: ReadonlySet<Permission>;
  /** null for super_admin (all districts); otherwise the only district the user may access. */
  districtId: string | null;
  /** Set ONLY by the dev-only mock auth (never in production). Such a context has no database row; skip DB writes for it. */
  devBypass?: true;
}

/**
 * Row of `authority_profiles`: portal-only identity, written exclusively by the service-role API.
 * `user_profiles` (shared with the farmer app, client-writable) is never consulted for portal authorization.
 */
export interface AuthorityProfileRow {
  id: string;
  auth_user_id: string;
  email: string | null;
  full_name: string;
  role: string;
  district_id: string | null;
  is_active: boolean;
}

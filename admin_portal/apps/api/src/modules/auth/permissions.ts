export const ROLES = [
  'super_admin',
  'district_magistrate',
  'municipality',
  'contractor',
  'officer',
  'electricity_officer',
  'operator',
] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'dashboard:read',
  'districts:read',
  'schemes:read',
  'farmers:read',
  'requests:read',
  'requests:review',
  'requests:assign',
  'requests:execute',
  'escalations:read',
  'pumps:read',
  'monitoring:read',
  'water_audits:read',
  'reports:read',
  'audit_logs:read',
  'authorities:read',
  'authorities:create',
  'schedules:read',
  'schedules:write',
  // System-wide views (all-district rollups). Held by super_admin only: it is part of PERMISSIONS but listed for no other role.
  'dashboard:system',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/**
 * Role -> permission matrix (PROPOSED DEFAULTS, pending product-owner confirmation).
 *
 * It lives in code because the roles/permissions/role_permissions tables do not exist in the shared
 * database yet and no migration has been approved. When they exist, load from there instead.
 *
 * `audit_logs:read` is scoped in the service: Super Admin sees all, a District Magistrate their district, others only their own actions.
 *
 * Sector roles (municipality, contractor, officer, electricity_officer, operator) see only requests the District Magistrate assigned to
 * their sector; they have no district-wide request access. Contractor/operator still have no scheme-level data access.
 */
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  super_admin: PERMISSIONS,
  district_magistrate: [
    'dashboard:read', 'districts:read', 'schemes:read', 'farmers:read', 'requests:read', 'requests:review',
    'escalations:read', 'pumps:read', 'monitoring:read', 'water_audits:read', 'reports:read',
    'authorities:read', 'authorities:create', 'audit_logs:read', 'schedules:read', 'schedules:write',
  ],
  officer: [
    'dashboard:read', 'districts:read', 'schemes:read', 'farmers:read', 'requests:read', 'requests:execute',
    'escalations:read', 'pumps:read', 'monitoring:read', 'water_audits:read', 'audit_logs:read', 'schedules:read', 'schedules:write',
  ],
  municipality: ['dashboard:read', 'districts:read', 'schemes:read', 'farmers:read', 'requests:read', 'requests:execute', 'reports:read', 'audit_logs:read'],
  electricity_officer: ['dashboard:read', 'districts:read', 'schemes:read', 'requests:read', 'requests:execute', 'pumps:read', 'monitoring:read', 'water_audits:read', 'reports:read', 'audit_logs:read', 'schedules:read'],
  // Sector roles see only requests the District Magistrate assigned to their sector (see irrigation-requests/visibility.ts).
  contractor: ['requests:read', 'requests:execute'],
  operator: ['requests:read', 'requests:execute'],
};

export const isRole = (value: unknown): value is Role => ROLES.includes(value as Role);

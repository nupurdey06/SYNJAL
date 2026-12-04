import type { Profile } from "@/types/domain";

/** UX gating only. The API enforces every permission independently. */
export const can = (profile: Profile | null, permission?: string): boolean =>
  !permission || (profile?.permissions.includes(permission) ?? false);

const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin",
  district_magistrate: "District Magistrate",
  municipality: "Municipality",
  contractor: "Contractor",
  officer: "Officer",
  electricity_officer: "Electricity Officer",
  operator: "Operator",
};
export const roleLabel = (role: string) => ROLE_LABELS[role] ?? role;

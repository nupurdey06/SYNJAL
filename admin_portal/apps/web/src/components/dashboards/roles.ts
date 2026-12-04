export const DASHBOARD_ROLES = [
  "super_admin",
  "district_magistrate",
  "municipality",
  "officer",
  "contractor",
  "electricity_officer",
  "operator",
] as const;

export type DashboardRole = (typeof DASHBOARD_ROLES)[number];

export const isDashboardRole = (v: string | null | undefined): v is DashboardRole =>
  DASHBOARD_ROLES.includes(v as never);

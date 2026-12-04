import { DistrictMagistrateDashboard } from "./DistrictMagistrateDashboard";
import { ElectricityOfficerDashboard } from "./ElectricityOfficerDashboard";
import { FieldWorkerDashboard } from "./FieldWorkerDashboard";
import { MunicipalityDashboard } from "./MunicipalityDashboard";
import { OfficerDashboard } from "./OfficerDashboard";
import { DASHBOARD_ROLES, isDashboardRole, type DashboardRole } from "./roles";
import { SuperAdminDashboard } from "./SuperAdminDashboard";
import { NotAvailableCard } from "./shared";

export { DASHBOARD_ROLES, isDashboardRole, type DashboardRole };

/**
 * Role -> dashboard component registry.
 * Rendering a component grants nothing: every number comes from an API call the server authorises with the caller's token.
 */
export function DashboardFor({ role }: { role: string }) {
  switch (role) {
    case "super_admin":
      return <SuperAdminDashboard />;
    case "district_magistrate":
      return <DistrictMagistrateDashboard />;
    case "officer":
      return <OfficerDashboard />;
    case "municipality":
      return <MunicipalityDashboard />;
    case "electricity_officer":
      return <ElectricityOfficerDashboard />;
    case "contractor":
    case "operator":
      return <FieldWorkerDashboard role={role} />;
    default:
      return (
        <NotAvailableCard
          title="Access denied"
          reason="Your account role is not recognised for any portal dashboard."
        />
      );
  }
}

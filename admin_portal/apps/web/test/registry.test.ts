import { describe, expect, it } from "vitest";
import { DASHBOARD_ROLES, isDashboardRole } from "../src/components/dashboards/roles";

describe("dashboard role registry", () => {
  it("accepts all 7 portal authority roles", () => {
    expect(DASHBOARD_ROLES).toHaveLength(7);
    for (const r of [
      "super_admin",
      "district_magistrate",
      "municipality",
      "officer",
      "contractor",
      "electricity_officer",
      "operator",
    ]) {
      expect(isDashboardRole(r)).toBe(true);
    }
  });

  it("rejects farmer, admin, empty and unknown roles", () => {
    expect(isDashboardRole("farmer")).toBe(false);
    expect(isDashboardRole("admin")).toBe(false);
    expect(isDashboardRole("")).toBe(false);
    expect(isDashboardRole(null)).toBe(false);
    expect(isDashboardRole(undefined)).toBe(false);
  });
});

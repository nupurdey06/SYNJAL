import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PERMISSIONS, ROLE_PERMISSIONS, type Role } from "../../api/src/modules/auth/permissions";
import { navGroups } from "../src/lib/nav";
import { can, roleLabel } from "../src/lib/permissions";
import type { Profile } from "../src/types/domain";

const profileFor = (role: Role): Profile =>
  ({ id: "p", email: null, fullName: "T", role, permissions: [...ROLE_PERMISSIONS[role]], districtId: null }) as Profile;

const visibleLabels = (role: Role | null) =>
  navGroups.flatMap((g) => g.items).filter((i) => can(role ? profileFor(role) : null, i.permission)).map((i) => i.label);

describe("can()", () => {
  it("allows items with no permission requirement", () => expect(can(null, undefined)).toBe(true));
  it("denies a missing profile when a permission is required", () => expect(can(null, "farmers:read")).toBe(false));
  it("checks the profile's permission list", () => {
    expect(can(profileFor("municipality"), "farmers:read")).toBe(true);
    expect(can(profileFor("municipality"), "audit_logs:read")).toBe(true);
    expect(can(profileFor("municipality"), "pumps:read")).toBe(false);
    expect(can(profileFor("contractor"), "requests:execute")).toBe(true);
    expect(can(profileFor("contractor"), "schemes:read")).toBe(false);
  });
});

describe("roleLabel()", () => {
  it("labels known roles and passes unknown ones through", () => {
    expect(roleLabel("super_admin")).toBe("Super Admin");
    expect(roleLabel("electricity_officer")).toBe("Electricity Officer");
    expect(roleLabel("mystery")).toBe("mystery");
  });
});

describe("navigation", () => {
  const items = navGroups.flatMap((g) => g.items);

  it("only lists pages that exist", () => {
    for (const { href } of items) {
      const page = resolve(__dirname, "../src/app/(portal)", `.${href}`, "page.tsx");
      expect(existsSync(page), `${href} has no page`).toBe(true);
    }
  });

  it("only references permissions the API defines", () => {
    for (const { permission, label } of items) {
      if (permission) expect(PERMISSIONS as readonly string[], `${label}: ${permission}`).toContain(permission);
    }
  });

  it("shows super admin every item", () => expect(visibleLabels("super_admin")).toHaveLength(items.length));

  it("shows audit logs only to roles holding audit_logs:read", () => {
    expect(visibleLabels("super_admin")).toContain("Audit Logs");
    expect(visibleLabels("district_magistrate")).toContain("Audit Logs");
    expect(visibleLabels("officer")).toContain("Audit Logs");
    expect(visibleLabels("municipality")).toContain("Audit Logs");
    expect(visibleLabels("electricity_officer")).toContain("Audit Logs");
    expect(visibleLabels("contractor")).not.toContain("Audit Logs");
    expect(visibleLabels("operator")).not.toContain("Audit Logs");
  });

  it("shows operators and contractors only Overview, Requests & Tickets, and Profile", () => {
    expect(visibleLabels("operator")).toEqual(["Overview", "Requests & Tickets", "Profile"]);
    expect(visibleLabels("contractor")).toEqual(["Overview", "Requests & Tickets", "Profile"]);
  });
});

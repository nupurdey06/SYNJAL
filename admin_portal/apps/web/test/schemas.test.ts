import { describe, expect, it } from "vitest";
import {
  DashboardSummarySchema,
  DistrictsDashboardSchema,
  IrrigationRequestSchema,
  ProfileSchema,
  parseBoundary,
} from "../src/lib/schemas";

describe("API boundary Zod schemas", () => {
  it("validates a valid /auth/me profile and preserves additive fields", () => {
    const out = parseBoundary(
      ProfileSchema,
      {
        id: "u1",
        email: "dm@odisha.gov.in",
        fullName: "Test DM",
        role: "district_magistrate",
        permissions: ["dashboard:read", "requests:review"],
        districtId: "d1",
        extraField: "ok",
      },
      "/auth/me",
    );
    expect(out.role).toBe("district_magistrate");
  });

  it("rejects malformed /auth/me payloads", () => {
    expect(() => parseBoundary(ProfileSchema, { id: "", role: "dm" }, "/auth/me")).toThrow(
      /Unexpected \/auth\/me response shape/,
    );
  });

  it("validates dashboard summary and districts rollups", () => {
    expect(
      parseBoundary(
        DashboardSummarySchema,
        { scope: "district", farmers: 4, schemes: 1, pumps: 3, requests: 9, requestsAwaitingReview: 2 },
        "/dashboard/summary",
      ).farmers,
    ).toBe(4);

    expect(
      parseBoundary(
        DistrictsDashboardSchema,
        {
          basis: "STORED_RECORDS",
          totals: { districts: 1, schemes: 1, pumps: 2, farmers: 3, requests: 4, openRequests: 2, escalatedL1: 1, escalatedL2: 0 },
          districts: [{ districtId: "d1", name: "Sambalpur", schemes: 1, pumps: 2, farmers: 3, requests: 4, openRequests: 2, escalatedL1: 1, escalatedL2: 0 }],
        },
        "/dashboard/districts",
      ).districts,
    ).toHaveLength(1);
  });

  it("validates irrigation request shape", () => {
    const req = parseBoundary(
      IrrigationRequestSchema,
      {
        id: "req_1",
        farmer_id: "JAL-OD-000001",
        farmer_name: "Kishan",
        scheme_id: "sch_1",
        crop_name: "Paddy",
        crop_stage: "Flowering",
        requested_hours: 4,
        estimated_volume_litres: 18000,
        urgency: "urgent",
        status: "submitted",
      },
      "/irrigation-requests",
    );
    expect(req.id).toBe("req_1");
  });
});

import { describe, expect, it } from "vitest";
import { fmtDate, fmtNum, fmtSlaCountdown } from "../src/components/ui/format";
import { ApiError } from "../src/lib/api-error";
import { isConflictError, isNotFoundError, mapApiError, safeNextPath } from "../src/lib/errors";

describe("mapApiError()", () => {
  it("maps all domain error codes to clear messages", () => {
    const cases: [number, string, string][] = [
      [409, "ALREADY_DECIDED", "already been recorded"],
      [409, "NOT_ASSIGNED", "assigned to a District Magistrate"],
      [403, "NOT_ASSIGNED_TO_YOU", "another District Magistrate"],
      [409, "NOTHING_TO_SCHEDULE", "no approved water requests"],
      [409, "ALREADY_SCHEDULED", "already been saved"],
      [409, "EMAIL_IN_USE", "farmer account"],
      [403, "ROLE_NOT_ALLOWED", "not permitted to assign or manage that role"],
      [400, "SELF_CHANGE", "own account"],
      [400, "DISTRICT_REQUIRED", "Select a district"],
      [403, "ACCOUNT_DEACTIVATED", "deactivated"],
      [403, "NO_JURISDICTION", "No district jurisdiction"],
    ];

    for (const [status, code, snippet] of cases) {
      const display = mapApiError(new ApiError(status, code, "raw", "corr-x"));
      expect(display.message.toLowerCase()).toContain(snippet.toLowerCase());
      expect(display.showReference).toBe(status === 403 || status >= 500);
    }
  });

  it("marks 409 conflicts and 404 not-found errors and includes correlationId on 500s", () => {
    const e409 = new ApiError(409, "ALREADY_DECIDED", "raw", "corr-1");
    expect(isConflictError(e409)).toBe(true);
    expect(isNotFoundError(e409)).toBe(false);

    const e500 = new ApiError(500, "INTERNAL", "Server error", "corr-500");
    expect(mapApiError(e500).showReference).toBe(true);
    expect(mapApiError(e500).correlationId).toBe("corr-500");

    const e404 = new ApiError(404, "NOT_FOUND", "Not found", "corr-404");
    expect(isNotFoundError(e404)).toBe(true);
  });

  it("validates safeNextPath against open redirects", () => {
    expect(safeNextPath("/irrigation-requests?tab=new")).toBe("/irrigation-requests?tab=new");
    expect(safeNextPath("//evil.example")).toBe("/dashboard");
    expect(safeNextPath("https://evil.example")).toBe("/dashboard");
    expect(safeNextPath("/login?reason=expired")).toBe("/dashboard");
    expect(safeNextPath(null)).toBe("/dashboard");
  });
});

describe("formatting helpers", () => {
  it("formats numbers with Indian grouping and null as em-dash", () => {
    expect(fmtNum(125000)).toBe("1,25,000");
    expect(fmtNum(null)).toBe("—");
    expect(fmtNum(undefined)).toBe("—");
  });

  it("formats ISO dates in IST as DD MMM YYYY, HH:mm", () => {
    expect(fmtDate("2026-12-04T07:30:00.000Z")).toBe("04 Dec 2026, 13:00");
    expect(fmtDate(null)).toBe("—");
  });

  it("computes SLA countdowns", () => {
    const now = Date.parse("2026-12-04T07:00:00.000Z");
    expect(fmtSlaCountdown("2026-12-04T09:30:00.000Z", now)).toEqual({ text: "Due in 2h 30m", overdue: false });
    expect(fmtSlaCountdown("2026-12-04T06:15:00.000Z", now)).toEqual({ text: "Overdue by 45m", overdue: true });
  });
});

import { describe, expect, it } from "vitest";
import { ROLE_PERMISSIONS, type Role } from "../../api/src/modules/auth/permissions";
import { allowedActionsFor, slaStatusFor, stageLabel, stageOf, stageTone } from "../src/components/requests/workflow";
import type { IrrigationRequest, Profile } from "../src/types/domain";

const profile = (role: Role, id = `${role}-1`): Profile => ({
  id,
  email: `${id}@odisha.gov.in`,
  fullName: role,
  role,
  permissions: [...ROLE_PERMISSIONS[role]],
  districtId: role === "super_admin" ? null : "dist-1",
});

const req = (overrides: Partial<IrrigationRequest> = {}): IrrigationRequest => ({
  id: "req-1",
  farmer_id: "JAL-OD-000001",
  farmer_name: "Farmer One",
  scheme_id: "sch-1",
  crop_name: "Paddy",
  crop_stage: "Vegetative",
  requested_hours: 4,
  estimated_volume_litres: 20000,
  urgency: "routine",
  notes: null,
  status: "submitted",
  submitted_at: "2026-12-04T06:00:00.000Z",
  officer_name: null,
  reviewed_at: null,
  decision_reason: null,
  allocated_hours: null,
  allocated_volume_litres: null,
  workflow_stage: null,
  assigned_dm_id: null,
  assigned_officer_id: null,
  sector_role: null,
  ...overrides,
});

describe("stage helpers", () => {
  it("defaults null workflow_stage to new and maps labels/tones", () => {
    expect(stageOf(req())).toBe("new");
    expect(stageLabel("new")).toBe("Submitted");
    expect(stageLabel("rejected")).toBe("Rejected");
    expect(stageTone("work_done")).toBe("warning");
    expect(stageTone("resolved")).toBe("success");
    expect(stageTone("rejected")).toBe("danger");
  });
});

describe("allowedActionsFor()", () => {
  const superAdmin = profile("super_admin");
  const dm = profile("district_magistrate", "dm-1");
  const otherDm = profile("district_magistrate", "dm-2");
  const officer = profile("officer", "off-1");
  const otherOfficer = profile("officer", "off-2");
  const contractor = profile("contractor", "con-1");

  it("at stage new: only super_admin can assign DM", () => {
    const r = req({ status: "submitted", workflow_stage: null });
    expect(allowedActionsFor(superAdmin, r).canAssignDm).toBe(true);
    expect(allowedActionsFor(dm, r).canAssignDm).toBe(false);
    expect(allowedActionsFor(dm, r).canDecide).toBe(false);
    expect(allowedActionsFor(officer, r).canCompleteWork).toBe(false);
  });

  it("at stage assigned_to_dm: assigned DM can decide, another DM cannot, super_admin can reassign DM", () => {
    const r = req({ status: "under_review", workflow_stage: "assigned_to_dm", assigned_dm_id: "dm-1" });
    expect(allowedActionsFor(dm, r).canDecide).toBe(true);
    expect(allowedActionsFor(dm, r).canAssignDm).toBe(false);
    expect(allowedActionsFor(otherDm, r).canDecide).toBe(false);
    expect(allowedActionsFor(superAdmin, r).canAssignDm).toBe(true);
    expect(allowedActionsFor(superAdmin, r).canDecide).toBe(true);
  });

  it("at stage dm_approved and sector_assigned: assigned DM can assign or reassign sector", () => {
    const approved = req({ status: "approved", workflow_stage: "dm_approved", assigned_dm_id: "dm-1" });
    expect(allowedActionsFor(dm, approved).canAssignSector).toBe(true);
    expect(allowedActionsFor(otherDm, approved).canAssignSector).toBe(false);

    const handed = req({
      status: "approved",
      workflow_stage: "sector_assigned",
      assigned_dm_id: "dm-1",
      assigned_officer_id: "off-1",
      sector_role: "officer",
    });
    expect(allowedActionsFor(dm, handed).canAssignSector).toBe(true);
    expect(allowedActionsFor(officer, handed).canCompleteWork).toBe(true);
    expect(allowedActionsFor(otherOfficer, handed).canCompleteWork).toBe(false);
    expect(allowedActionsFor(contractor, handed).canCompleteWork).toBe(false);
  });

  it("supports legacy sector_role fallback when assigned_officer_id is null", () => {
    const legacy = req({
      status: "approved",
      workflow_stage: "sector_assigned",
      assigned_dm_id: "dm-1",
      assigned_officer_id: null,
      sector_role: "contractor",
    });
    expect(allowedActionsFor(contractor, legacy).canCompleteWork).toBe(true);
    expect(allowedActionsFor(officer, legacy).canCompleteWork).toBe(false);
  });

  it("at stage work_done: assigned DM can verify or send back", () => {
    const done = req({ status: "approved", workflow_stage: "work_done", assigned_dm_id: "dm-1" });
    expect(allowedActionsFor(dm, done).canVerify).toBe(true);
    expect(allowedActionsFor(dm, done).canSendBack).toBe(true);
    expect(allowedActionsFor(otherDm, done).canVerify).toBe(false);
    expect(allowedActionsFor(officer, done).canCompleteWork).toBe(false);
  });

  it("terminal stages rejected and resolved allow no workflow or decision actions", () => {
    for (const r of [
      req({ status: "rejected", workflow_stage: "rejected", assigned_dm_id: "dm-1" }),
      req({ status: "fulfilled", workflow_stage: "resolved", assigned_dm_id: "dm-1", assigned_officer_id: "off-1" }),
    ]) {
      for (const actor of [superAdmin, dm, officer]) {
        const a = allowedActionsFor(actor, r);
        expect(a.canAssignDm).toBe(false);
        expect(a.canDecide).toBe(false);
        expect(a.canAssignSector).toBe(false);
        expect(a.canCompleteWork).toBe(false);
        expect(a.canVerify).toBe(false);
        expect(a.canSendBack).toBe(false);
      }
    }
  });
});

describe("slaStatusFor()", () => {
  it("computes L1 (5h) and L2 (48h) countdowns for open requests and hides them on closed requests", () => {
    const now = Date.parse("2026-12-04T12:00:00.000Z");
    const open = req({ status: "submitted", submitted_at: "2026-12-04T06:00:00.000Z" });
    const sla = slaStatusFor(open, now);
    expect(sla.l1).toEqual({ text: "Overdue by 1h 0m", overdue: true });
    expect(sla.l2).toEqual({ text: "Due in 42h 0m", overdue: false });

    const closed = req({ status: "approved", submitted_at: "2026-12-04T06:00:00.000Z" });
    expect(slaStatusFor(closed, now)).toEqual({ l1: null, l2: null });
  });
});

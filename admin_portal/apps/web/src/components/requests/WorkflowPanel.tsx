"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { DateText } from "@/components/ui/DateText";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { CopyReference } from "@/components/ui/states";
import { apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { isConflictError, mapApiError } from "@/lib/errors";
import { roleLabel } from "@/lib/permissions";
import { useAuth } from "@/providers/AuthProvider";
import type { IrrigationRequest, WorkflowEvent } from "@/types/domain";
import { AssignOfficialDialog, type AssignPayload } from "./AssignOfficialDialog";
import { isTicket } from "./category";
import { allowedActionsFor, STAGES, stageLabel, stageOf } from "./workflow";

const textarea =
  "w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";
type DialogKind = "assign_dm" | "assign_sector" | "complete" | "verify" | "send_back" | null;

/** Stage tracker, the actions the signed-in role may take now, and the step history. UX only: the API and database re-check every step. */
export function WorkflowPanel({ request, events }: { request: IrrigationRequest; events: WorkflowEvent[] }) {
  const { profile } = useAuth();
  const qc = useQueryClient();
  const stage = stageOf(request);
  const [open, setOpen] = useState<DialogKind>(null);
  const [note, setNote] = useState("");
  const base = `/irrigation-requests/${encodeURIComponent(request.id)}`;

  const actions = allowedActionsFor(profile, request);

  const run = useMutation({
    mutationFn: async (body: AssignPayload | { action: "COMPLETE_WORK" | "VERIFY" | "SEND_BACK"; note?: string }) =>
      (await apiFetch<{ stage: string; status: string; accountCreated?: boolean; invitationSent?: boolean }>(`${base}/workflow`, {
        method: "POST",
        body: JSON.stringify(body),
      })).data,
    onSuccess: async (res, vars) => {
      setOpen(null);
      setNote("");
      if (vars.action === "ASSIGN_DM" || vars.action === "ASSIGN_SECTOR") {
        const extra = res.accountCreated
          ? res.invitationSent
            ? " Account created and invitation email sent."
            : " Account created (invitation email failed; resend from User Management)."
          : "";
        toast.success(`${vars.action === "ASSIGN_DM" ? "District Magistrate assigned." : "Sector official assigned."}${extra}`);
      } else if (vars.action === "COMPLETE_WORK") {
        toast.success("Work completion report submitted.");
      } else if (vars.action === "VERIFY") {
        toast.success("Request verified and resolved.");
      } else {
        toast.success("Sent back to sector official.");
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: [base] }),
        qc.invalidateQueries({ queryKey: ["/irrigation-requests"] }),
        qc.invalidateQueries({ queryKey: ["/escalations"] }),
      ]);
    },
    onError: async (err) => {
      if (isConflictError(err)) {
        await Promise.all([
          qc.invalidateQueries({ queryKey: [base] }),
          qc.invalidateQueries({ queryKey: ["/irrigation-requests"] }),
        ]);
      }
      toast.error(mapApiError(err).message);
    },
  });

  const close = (o: boolean) => {
    if (!o) {
      setOpen(null);
      setNote("");
      run.reset();
    }
  };
  const noteOk = note.trim().length >= 3;
  const reached = (key: string) =>
    STAGES.findIndex((s) => s.key === key) <= STAGES.findIndex((s) => s.key === (stage === "rejected" ? "assigned_to_dm" : stage));

  const errDisplay = run.error ? mapApiError(run.error) : null;

  return (
    <div className="space-y-4 rounded-xl border border-line bg-white p-5">
      <h2 className="text-sm font-semibold text-ink">Workflow &amp; Timeline</h2>

      {stage === "rejected" ? (
        <p className="text-sm font-medium text-danger">Rejected by the District Magistrate (terminal).</p>
      ) : (
        <ol className="flex flex-wrap gap-2" aria-label="Workflow stages">
          {STAGES.map((s) => (
            <li
              key={s.key}
              aria-current={s.key === stage ? "step" : undefined}
              className={cn(
                "flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium",
                reached(s.key) ? "bg-mint text-forest" : "bg-surface text-muted",
                s.key === stage && "ring-2 ring-brand",
              )}
            >
              {reached(s.key) && s.key !== stage && <Check size={12} aria-hidden />}
              {s.label}
            </li>
          ))}
        </ol>
      )}

      <p className="text-sm text-muted">
        Current stage: <span className="font-medium text-ink">{stageLabel(stage)}</span>
        {request.sector_role && stage !== "new" && stage !== "assigned_to_dm" && stage !== "dm_approved" && (
          <>
            {" "}
            · sector: <span className="font-medium text-ink">{roleLabel(request.sector_role)}</span>
          </>
        )}
      </p>

      {stage === "new" && !actions.canAssignDm && (
        <p className="text-sm text-muted">Waiting for a Super Admin to assign a District Magistrate.</p>
      )}
      {stage === "assigned_to_dm" && !actions.isAssignedDm && profile?.role === "district_magistrate" && (
        <p className="text-sm text-muted">
          This request is not assigned to you; it is visible in your district because it crossed an escalation threshold.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {actions.canAssignDm && (
          <Button onClick={() => setOpen("assign_dm")}>
            {stage === "new" ? "Assign District Magistrate" : "Reassign District Magistrate"}
          </Button>
        )}
        {actions.canAssignSector && (
          <Button onClick={() => setOpen("assign_sector")}>
            {stage === "sector_assigned" ? "Reassign sector" : "Assign sector"}
          </Button>
        )}
        {actions.canCompleteWork && <Button onClick={() => setOpen("complete")}>Mark work complete</Button>}
        {actions.canVerify && (
          <>
            <Button onClick={() => setOpen("verify")}>Verify and resolve</Button>
            <Button variant="secondary" onClick={() => setOpen("send_back")}>
              Send back
            </Button>
          </>
        )}
      </div>

      {request.execution_notes && stage !== "sector_assigned" && (
        <p className="rounded-lg border border-line bg-surface px-3 py-2 text-sm">
          <span className="font-medium text-ink">Work report:</span> {request.execution_notes}
        </p>
      )}

      <AssignOfficialDialog
        open={open === "assign_dm"}
        onOpenChange={close}
        action="ASSIGN_DM"
        requestId={request.id}
        pending={run.isPending}
        error={run.error}
        title="Assign District Magistrate"
        description="Choose an active District Magistrate in this district, or enter a name and email to provision a new one."
        confirmLabel="Assign District Magistrate"
        location={request.location}
        roles={["district_magistrate"]}
        defaultSubject={`SYNJAL: ${isTicket(request) ? "ticket" : "request"} ${request.id} assigned to you`}
        onSubmit={(payload) => run.mutate(payload)}
      />

      <AssignOfficialDialog
        open={open === "assign_sector"}
        onOpenChange={close}
        action="ASSIGN_SECTOR"
        requestId={request.id}
        pending={run.isPending}
        error={run.error}
        title="Assign sector official"
        description="Pick an active official in this district, or enter a name, email, and sector role. Only that official can complete the work."
        confirmLabel="Assign sector"
        location={request.location}
        roles={["electricity_officer", "officer", "municipality", "contractor", "operator"]}
        defaultSubject={`SYNJAL: ${isTicket(request) ? "ticket" : "request"} ${request.id} assigned to you for action`}
        onSubmit={(payload) => run.mutate(payload)}
      />

      {(
        [
          ["complete", "Mark work complete", "Describe the work done (required, min 3 chars)", "Submit report"],
          ["verify", "Verify and resolve", "Verification remarks (optional)", "Resolve"],
          ["send_back", "Send back to sector", "What must be redone (required, min 3 chars)", "Send back"],
        ] as const
      ).map(([key, title, label, confirm]) => (
        <ConfirmDialog
          key={key}
          open={open === key}
          onOpenChange={close}
          pending={run.isPending}
          title={title}
          description={key === "verify" ? "Resolving notifies the farmer that the work is fulfilled." : "Recorded in the request history."}
          confirmLabel={confirm}
          destructive={key === "send_back"}
          onConfirm={() => {
            if (key === "verify" || noteOk) {
              run.mutate({
                action: key === "complete" ? "COMPLETE_WORK" : key === "verify" ? "VERIFY" : "SEND_BACK",
                note: note.trim() || undefined,
              });
            }
          }}
        >
          <label className="block text-sm font-medium text-ink">
            {label}
            <textarea
              className={`${textarea} mt-1.5`}
              rows={3}
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          {key !== "verify" && !noteOk && <p className="mt-1 text-xs text-danger">At least 3 characters are required.</p>}
          {errDisplay && (
            <div role="alert" className="mt-2 space-y-1 text-sm text-danger">
              <p>{errDisplay.message}</p>
              {errDisplay.showReference && errDisplay.correlationId && <CopyReference correlationId={errDisplay.correlationId} />}
            </div>
          )}
        </ConfirmDialog>
      ))}

      {events.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Timeline history</h3>
          <ul className="space-y-2 text-sm">
            {events.map((e) => (
              <li key={e.id} className="border-l-2 border-line pl-3">
                <span className="font-medium capitalize">{e.action.replace(/_/g, " ").toLowerCase()}</span> · {e.actor_name} (
                {roleLabel(e.actor_role)}) · <DateText iso={e.created_at} className="text-muted" />
                {e.subject && <p className="text-ink">Subject: {e.subject}</p>}
                {e.note && <p className="text-muted">{e.note}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

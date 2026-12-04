"use client";

import * as RadixDialog from "@radix-ui/react-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { CopyReference } from "@/components/ui/states";
import { apiFetch } from "@/lib/api-client";
import { isConflictError, mapApiError } from "@/lib/errors";
import { can } from "@/lib/permissions";
import { useAuth } from "@/providers/AuthProvider";
import type { IrrigationRequest } from "@/types/domain";
import { isTicket } from "./category";

type Mode = "APPROVED" | "REJECTED" | "REVIEWED_NO_CHANGE";
const OPEN = ["submitted", "under_review"];
const textarea =
  "w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

const waterApproveSchema = z.object({
  allocatedHours: z.coerce.number().positive("Allocated hours must be greater than 0"),
  allocatedVolumeLitres: z.coerce.number().positive("Allocated volume must be greater than 0"),
  remarks: z.string().max(1000).optional(),
});

const rejectSchema = z.object({
  reason: z.string().trim().min(3, "A reason of at least 3 characters is required").max(1000),
});

/** UX only: the API re-checks permission, jurisdiction and that the request is still open. */
export function DecisionPanel({ request }: { request: IrrigationRequest }) {
  const { profile } = useAuth();
  const qc = useQueryClient();
  const ticket = isTicket(request);
  const [mode, setMode] = useState<Mode | null>(null);
  const [hours, setHours] = useState(String(request.requested_hours));
  const [volume, setVolume] = useState(String(request.estimated_volume_litres));
  const [text, setText] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ hours?: string; volume?: string; text?: string }>({});

  const base = `/irrigation-requests/${encodeURIComponent(request.id)}`;

  const mutation = useMutation({
    mutationFn: async (body: object) =>
      apiFetch(`${base}/decision`, { method: "POST", body: JSON.stringify(body) }),
    onSuccess: async () => {
      const label =
        mode === "APPROVED"
          ? ticket
            ? "Ticket accepted"
            : "Request approved"
          : mode === "REJECTED"
            ? "Request rejected"
            : "Review recorded";
      toast.success(label);
      setMode(null);
      setText("");
      setFieldErrors({});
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

  if (!can(profile, "requests:review")) return null;
  if (!OPEN.includes(request.status)) {
    return <p className="text-sm text-muted">This request has been decided; no further decision is available.</p>;
  }

  function openMode(next: Mode) {
    setHours(String(request.requested_hours));
    setVolume(String(request.estimated_volume_litres));
    setMode(next);
    setText("");
    setFieldErrors({});
    mutation.reset();
  }

  function submitDecision(e: React.FormEvent) {
    e.preventDefault();
    setFieldErrors({});
    if (mode === "APPROVED") {
      if (ticket) {
        mutation.mutate({ decision: "APPROVED", remarks: text.trim() || undefined });
        return;
      }
      const parsed = waterApproveSchema.safeParse({
        allocatedHours: hours,
        allocatedVolumeLitres: volume,
        remarks: text.trim() || undefined,
      });
      if (!parsed.success) {
        const flat = parsed.error.flatten().fieldErrors;
        setFieldErrors({
          hours: flat.allocatedHours?.[0],
          volume: flat.allocatedVolumeLitres?.[0],
          text: flat.remarks?.[0],
        });
        return;
      }
      mutation.mutate({ decision: "APPROVED", ...parsed.data });
      return;
    }

    if (mode === "REJECTED") {
      const parsed = rejectSchema.safeParse({ reason: text });
      if (!parsed.success) {
        setFieldErrors({ text: parsed.error.flatten().fieldErrors.reason?.[0] });
        return;
      }
      mutation.mutate({ decision: "REJECTED", reason: parsed.data.reason });
      return;
    }

    mutation.mutate({ decision: "REVIEWED_NO_CHANGE", note: text.trim() || undefined });
  }

  const errDisplay = mutation.error ? mapApiError(mutation.error) : null;

  return (
    <div className="rounded-xl border border-line bg-white p-5">
      <h2 className="text-sm font-semibold text-ink">District Magistrate decision</h2>
      <p className="mt-1 text-xs text-muted">
        {ticket
          ? "Accept or reject this electricity ticket, or record a review without changing status."
          : "Approve with water allocation, reject with a mandatory reason, or record a review without changing status."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={() => openMode("APPROVED")}>{ticket ? "Accept ticket" : "Approve"}</Button>
        <Button variant="danger" onClick={() => openMode("REJECTED")}>
          Reject
        </Button>
        <Button variant="secondary" onClick={() => openMode("REVIEWED_NO_CHANGE")}>
          Make no changes
        </Button>
      </div>

      <RadixDialog.Root open={mode !== null} onOpenChange={(o) => { if (!o) { setMode(null); mutation.reset(); } }}>
        <RadixDialog.Portal>
          <RadixDialog.Overlay className="fixed inset-0 z-40 bg-black/50" />
          <RadixDialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl bg-white p-6 shadow-lg focus:outline-none">
            <RadixDialog.Title className="text-lg font-semibold text-navy">
              {mode === "APPROVED" ? (ticket ? "Accept ticket" : "Approve request") : mode === "REJECTED" ? "Reject request" : "Mark as reviewed, no change"}
            </RadixDialog.Title>
            <RadixDialog.Description className="mt-1 text-sm text-muted">
              {mode === "REVIEWED_NO_CHANGE"
                ? "Records that you reviewed it. The request stays open and the farmer is not notified."
                : mode === "REJECTED"
                  ? "Rejection is terminal and notifies the farmer in the mobile app."
                  : "The farmer is notified in the mobile app."}
            </RadixDialog.Description>

            <form className="mt-4 space-y-3" onSubmit={submitDecision} noValidate>
              {mode === "APPROVED" && !ticket && (
                <>
                  <Field
                    label="Allocated hours"
                    type="number"
                    min="0"
                    step="0.5"
                    value={hours}
                    error={fieldErrors.hours}
                    onChange={(e) => setHours(e.target.value)}
                  />
                  <Field
                    label="Allocated volume (litres)"
                    type="number"
                    min="0"
                    value={volume}
                    error={fieldErrors.volume}
                    onChange={(e) => setVolume(e.target.value)}
                  />
                </>
              )}

              <label className="block text-sm font-medium text-ink">
                {mode === "REJECTED" ? "Reason (required, min 3 chars)" : "Remarks (optional)"}
                <textarea
                  className={`${textarea} mt-1.5`}
                  rows={3}
                  maxLength={1000}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
                {fieldErrors.text && <span className="mt-1 block text-xs text-danger">{fieldErrors.text}</span>}
              </label>

              {errDisplay && (
                <div role="alert" className="space-y-1.5 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
                  <p>{errDisplay.message}</p>
                  {errDisplay.showReference && errDisplay.correlationId && <CopyReference correlationId={errDisplay.correlationId} />}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3">
                <RadixDialog.Close asChild>
                  <Button variant="secondary" disabled={mutation.isPending}>
                    Cancel
                  </Button>
                </RadixDialog.Close>
                <Button type="submit" variant={mode === "REJECTED" ? "danger" : "primary"} disabled={mutation.isPending}>
                  {mutation.isPending
                    ? "Working…"
                    : mode === "APPROVED"
                      ? ticket
                        ? "Accept"
                        : "Approve"
                      : mode === "REJECTED"
                        ? "Confirm rejection"
                        : "Record review"}
                </Button>
              </div>
            </form>
          </RadixDialog.Content>
        </RadixDialog.Portal>
      </RadixDialog.Root>
    </div>
  );
}

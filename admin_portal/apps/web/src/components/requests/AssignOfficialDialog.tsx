"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import * as RadixDialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { CopyReference } from "@/components/ui/states";
import { STALE_TIMES } from "@/hooks/useApi";
import { apiFetch } from "@/lib/api-client";
import { mapApiError } from "@/lib/errors";
import { roleLabel } from "@/lib/permissions";
import type { AssignableOfficial, RequestLocation } from "@/types/domain";

export type AssignPayload =
  | { action: "ASSIGN_DM"; districtMagistrateId: string; subject?: string }
  | { action: "ASSIGN_DM"; fullName: string; email: string; subject?: string }
  | { action: "ASSIGN_SECTOR"; officerId: string; subject?: string }
  | { action: "ASSIGN_SECTOR"; fullName: string; email: string; role: string; subject?: string };

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  action: "ASSIGN_DM" | "ASSIGN_SECTOR";
  requestId: string;
  title: string;
  description: string;
  confirmLabel: string;
  roles: readonly string[];
  location?: RequestLocation;
  defaultSubject: string;
  pending: boolean;
  error: unknown;
  onSubmit: (payload: AssignPayload) => void;
}

const formSchema = z.object({
  mode: z.enum(["existing", "new"]),
  officialId: z.string(),
  fullName: z.string().trim().max(120),
  email: z.string().trim().max(254),
  role: z.string(),
  subject: z.string().trim().min(1, "Subject is required").max(150, "Subject must be 150 characters or fewer"),
}).superRefine((v, ctx) => {
  if (v.mode === "existing") {
    if (!v.officialId) {
      ctx.addIssue({ code: "custom", path: ["officialId"], message: "Select an official from the list" });
    }
    return;
  }
  if (v.fullName.trim().length < 2) {
    ctx.addIssue({ code: "custom", path: ["fullName"], message: "Name must be at least 2 characters" });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) {
    ctx.addIssue({ code: "custom", path: ["email"], message: "Enter a valid email address" });
  }
  if (!v.role) {
    ctx.addIssue({ code: "custom", path: ["role"], message: "Select a role" });
  }
});

type FormValues = z.infer<typeof formSchema>;

export function AssignOfficialDialog({
  open,
  onOpenChange,
  action,
  requestId,
  title,
  description,
  confirmLabel,
  roles,
  location,
  defaultSubject,
  pending,
  error,
  onSubmit,
}: Props) {
  const endpoint =
    action === "ASSIGN_DM"
      ? `/irrigation-requests/${encodeURIComponent(requestId)}/assignable-dms`
      : `/irrigation-requests/${encodeURIComponent(requestId)}/assignable-officers`;

  const eligible = useQuery({
    queryKey: [endpoint],
    enabled: open,
    staleTime: STALE_TIMES.list,
    queryFn: async () => (await apiFetch<AssignableOfficial[]>(endpoint)).data,
  });

  const initializedRef = useRef(false);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    reset,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      mode: "existing",
      officialId: "",
      fullName: "",
      email: "",
      role: roles.length === 1 ? roles[0]! : "",
      subject: defaultSubject,
    },
  });

  useEffect(() => {
    if (!open) {
      initializedRef.current = false;
      reset({
        mode: "existing",
        officialId: "",
        fullName: "",
        email: "",
        role: roles.length === 1 ? roles[0]! : "",
        subject: defaultSubject,
      });
    }
  }, [open, reset, roles, defaultSubject]);

  useEffect(() => {
    if (!open || eligible.isPending || initializedRef.current) return;
    const list = eligible.data ?? [];
    if (list.length > 0) {
      setValue("mode", "existing");
      setValue("officialId", list[0]!.id);
    } else {
      setValue("mode", "new");
    }
    initializedRef.current = true;
  }, [open, eligible.isPending, eligible.data, setValue]);

  const mode = useWatch({ control, name: "mode" });
  const list = eligible.data ?? [];
  const errDisplay = error ? mapApiError(error) : null;

  function submitForm(values: FormValues) {
    const subj = values.subject.trim();
    if (values.mode === "existing") {
      if (action === "ASSIGN_DM") {
        onSubmit({ action: "ASSIGN_DM", districtMagistrateId: values.officialId, subject: subj });
      } else {
        onSubmit({ action: "ASSIGN_SECTOR", officerId: values.officialId, subject: subj });
      }
      return;
    }
    if (action === "ASSIGN_DM") {
      onSubmit({
        action: "ASSIGN_DM",
        fullName: values.fullName.trim(),
        email: values.email.trim().toLowerCase(),
        subject: subj,
      });
    } else {
      onSubmit({
        action: "ASSIGN_SECTOR",
        fullName: values.fullName.trim(),
        email: values.email.trim().toLowerCase(),
        role: values.role,
        subject: subj,
      });
    }
  }

  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="fixed inset-0 z-40 bg-black/50" />
        <RadixDialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl bg-white p-6 shadow-lg focus:outline-none">
          <RadixDialog.Title className="text-lg font-semibold text-navy">{title}</RadixDialog.Title>
          <RadixDialog.Description className="mt-1 text-sm text-muted">{description}</RadixDialog.Description>

          <form className="mt-4 space-y-3" onSubmit={handleSubmit(submitForm)} noValidate>
            {eligible.isPending ? (
              <Skeleton className="h-10 w-full" />
            ) : eligible.error ? (
              <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
                Could not load eligible officials: {mapApiError(eligible.error).message}
              </p>
            ) : (
              <>
                {list.length === 0 && (
                  <p role="status" className="rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-xs font-medium text-[#8a5a0b] dark:text-warning">
                    {action === "ASSIGN_DM"
                      ? "No active District Magistrate found for this district."
                      : "No active sector officials found for this district."}
                  </p>
                )}

                <div className="flex gap-2 rounded-lg border border-line bg-surface p-1 text-xs font-medium">
                  <button
                    type="button"
                    disabled={list.length === 0}
                    onClick={() => setValue("mode", "existing")}
                    className={`flex-1 rounded-md px-3 py-1.5 transition ${
                      mode === "existing" ? "bg-white text-forest shadow-xs" : "text-muted hover:text-ink disabled:opacity-50"
                    }`}
                  >
                    Existing official ({list.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setValue("mode", "new")}
                    className={`flex-1 rounded-md px-3 py-1.5 transition ${
                      mode === "new" ? "bg-white text-forest shadow-xs" : "text-muted hover:text-ink"
                    }`}
                  >
                    Enter name &amp; email
                  </button>
                </div>

                {mode === "existing" ? (
                  <div>
                    <label htmlFor="assign-existing" className="mb-1.5 block text-sm font-medium text-ink">
                      {action === "ASSIGN_DM" ? "District Magistrate" : "Sector official"}
                    </label>
                    <Select id="assign-existing" label="Eligible official" className="w-full" {...register("officialId")}>
                      <option value="">Select an official</option>
                      {list.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.full_name} · {o.email ?? "no email"} ({roleLabel(o.role)} · {o.districtName})
                        </option>
                      ))}
                    </Select>
                    {errors.officialId && <p className="mt-1 text-xs text-danger">{errors.officialId.message}</p>}
                  </div>
                ) : (
                  <>
                    <Field label="Name" autoComplete="off" error={errors.fullName?.message} {...register("fullName")} />
                    <Field label="Email" type="email" autoComplete="off" error={errors.email?.message} {...register("email")} />
                    <div>
                      <label htmlFor="assign-role" className="mb-1.5 block text-sm font-medium text-ink">
                        Role
                      </label>
                      <Select id="assign-role" label="Role" className="w-full" disabled={roles.length === 1} {...register("role")}>
                        <option value="">Select a role</option>
                        {roles.map((r) => (
                          <option key={r} value={r}>
                            {roleLabel(r)}
                          </option>
                        ))}
                      </Select>
                      {errors.role && <p className="mt-1 text-xs text-danger">{errors.role.message}</p>}
                    </div>
                  </>
                )}
              </>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="District" value={location?.district ?? ""} readOnly placeholder="Taken from the request" />
              <Field
                label="Location"
                value={[location?.village, location?.block, location?.address].filter(Boolean).join(", ")}
                readOnly
                placeholder="Taken from the request"
              />
            </div>

            <Field label="Subject" maxLength={150} error={errors.subject?.message} {...register("subject")} />

            <p className="text-xs text-muted">
              {mode === "new"
                ? "If no account exists for this email, one is created in this district and an invitation link is sent (no password is emailed)."
                : "The selected official receives an assignment email and the action is recorded in the request history."}
            </p>

            {errDisplay && (
              <div role="alert" className="space-y-1.5 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
                <p>{errDisplay.message}</p>
                {errDisplay.showReference && errDisplay.correlationId && <CopyReference correlationId={errDisplay.correlationId} />}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3">
              <RadixDialog.Close asChild>
                <Button variant="secondary" disabled={pending}>
                  Cancel
                </Button>
              </RadixDialog.Close>
              <Button type="submit" disabled={pending || eligible.isPending}>
                {pending ? "Working…" : confirmLabel}
              </Button>
            </div>
          </form>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import * as RadixDialog from "@radix-ui/react-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable, type Column } from "@/components/ui/DataTable";
import { DateText } from "@/components/ui/DateText";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { Select } from "@/components/ui/Select";
import { CopyReference, StaleIndicator } from "@/components/ui/states";
import { STALE_TIMES, usePagedQuery } from "@/hooks/useApi";
import { useDistricts } from "@/hooks/useSchemes";
import { apiFetch } from "@/lib/api-client";
import { mapApiError } from "@/lib/errors";
import { can, roleLabel } from "@/lib/permissions";
import { useAuth } from "@/providers/AuthProvider";
import type { Authority } from "@/types/domain";

const SUBORDINATE = ["municipality", "contractor", "officer", "electricity_officer", "operator"] as const;
const ALL_ROLES = ["super_admin", "district_magistrate", ...SUBORDINATE] as const;

const createSchema = (isSuper: boolean) =>
  z
    .object({
      fullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(120),
      email: z.string().trim().min(1, "Email is required").email("Enter a valid email address").max(254),
      role: z.string().min(1, "Role is required"),
      districtId: z.string(),
    })
    .superRefine((v, ctx) => {
      if (isSuper && v.role !== "super_admin" && !v.districtId) {
        ctx.addIssue({ code: "custom", path: ["districtId"], message: "Select a district for this role" });
      }
    });

type CreateValues = { fullName: string; email: string; role: string; districtId: string };

function AuthoritiesContent() {
  const router = useRouter();
  const search = useSearchParams();
  const { profile } = useAuth();
  const qc = useQueryClient();
  const page = Math.max(1, Number(search.get("page") ?? "1") || 1);

  const [createOpen, setCreateOpen] = useState(false);
  const [toggleTarget, setToggleTarget] = useState<Authority | null>(null);

  const isSuper = profile?.role === "super_admin";
  const canCreate = can(profile, "authorities:create");
  const q = usePagedQuery<Authority>("/authorities", { page, limit: 25 }, { staleTime: STALE_TIMES.list });
  const districts = useDistricts();

  const districtName = (id: string | null) =>
    id ? (districts.data?.find((d) => d.id === id)?.name ?? id) : "All districts";

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateValues>({
    resolver: zodResolver(createSchema(isSuper)),
    defaultValues: { fullName: "", email: "", role: "officer", districtId: "" },
  });

  const selectedRole = useWatch({ control, name: "role" });
  const needsDistrict = isSuper && selectedRole !== "super_admin";

  const refresh = () => qc.invalidateQueries({ queryKey: ["/authorities"] });

  const create = useMutation({
    mutationFn: async (values: CreateValues) =>
      (
        await apiFetch<{ id: string; invitationSent: boolean; invitationFailure: string | null }>("/authorities", {
          method: "POST",
          body: JSON.stringify({
            fullName: values.fullName.trim(),
            email: values.email.trim().toLowerCase(),
            role: values.role,
            districtId: values.role === "super_admin" || !isSuper ? undefined : values.districtId,
          }),
        })
      ).data,
    onSuccess: async (r) => {
      setCreateOpen(false);
      reset({ fullName: "", email: "", role: "officer", districtId: "" });
      if (r.invitationSent) {
        toast.success("Account created. A single-use set-password link was sent.");
      } else {
        toast.warning("Account created, but the invitation email failed. Use “Resend invite”.");
      }
      await refresh();
    },
    onError: (err) => {
      toast.error(mapApiError(err).message);
    },
  });

  const toggle = useMutation({
    mutationFn: async (a: Authority) =>
      apiFetch(`/authorities/${encodeURIComponent(a.id)}/active`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !a.is_active }),
      }),
    onSuccess: async (_res, a) => {
      toast.success(a.is_active ? `${a.full_name} deactivated.` : `${a.full_name} activated.`);
      setToggleTarget(null);
      await refresh();
    },
    onError: (err) => {
      toast.error(mapApiError(err).message);
    },
  });

  const resend = useMutation({
    mutationFn: async (a: Authority) =>
      (await apiFetch<{ invitationSent: boolean }>(`/authorities/${encodeURIComponent(a.id)}/invite`, { method: "POST" })).data,
    onSuccess: (r) => {
      if (r.invitationSent) toast.success("Invitation email sent.");
      else toast.warning("The email could not be sent. Try again later.");
    },
    onError: (err) => {
      toast.error(mapApiError(err).message);
    },
  });

  const columns: Column<Authority>[] = [
    { key: "n", header: "Name", cell: (a) => <span className="font-medium">{a.full_name}</span> },
    { key: "e", header: "Email", cell: (a) => a.email ?? "—" },
    { key: "r", header: "Role", cell: (a) => roleLabel(a.role) },
    { key: "d", header: "District", cell: (a) => districtName(a.district_id) },
    {
      key: "s",
      header: "Status",
      cell: (a) => <Badge tone={a.is_active ? "success" : "neutral"}>{a.is_active ? "Active" : "Deactivated"}</Badge>,
    },
    { key: "c", header: "Created", cell: (a) => <DateText iso={a.created_at} /> },
    ...(canCreate
      ? [
          {
            key: "x",
            header: "Actions",
            cell: (a: Authority) =>
              a.id === profile?.id ? (
                <span className="text-xs text-muted">Current user</span>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    disabled={toggle.isPending}
                    onClick={() => {
                      toggle.reset();
                      setToggleTarget(a);
                    }}
                  >
                    {a.is_active ? "Deactivate" : "Activate"}
                  </Button>
                  <Button variant="ghost" disabled={resend.isPending} onClick={() => resend.mutate(a)}>
                    Resend invite
                  </Button>
                </div>
              ),
          },
        ]
      : []),
  ];

  const roles = isSuper ? ALL_ROLES : SUBORDINATE;
  const createErr = create.error ? mapApiError(create.error) : null;
  const actionErr = toggle.error || resend.error ? mapApiError(toggle.error ?? resend.error) : null;

  return (
    <div className="space-y-4">
      <PageHeader
        title="User Management"
        description="Officials are provisioned by invitation only; there is no public sign-up."
        actions={
          <div className="flex items-center gap-3">
            <StaleIndicator isFetching={q.isFetching} dataUpdatedAt={q.dataUpdatedAt} />
            {canCreate && (
              <Button
                onClick={() => {
                  create.reset();
                  reset({ fullName: "", email: "", role: "officer", districtId: "" });
                  setCreateOpen(true);
                }}
              >
                Add official
              </Button>
            )}
          </div>
        }
      />

      {actionErr && (
        <div role="alert" className="space-y-1 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          <p>{actionErr.message}</p>
          {actionErr.showReference && actionErr.correlationId && <CopyReference correlationId={actionErr.correlationId} />}
        </div>
      )}

      <DataTable
        columns={columns}
        rows={q.data?.rows}
        rowKey={(a) => a.id}
        loading={q.isLoading}
        errorObj={q.error}
        onRetry={() => q.refetch()}
        emptyTitle="No officials yet"
        mobileCard={(a) => (
          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-ink">{a.full_name}</span>
              <Badge tone={a.is_active ? "success" : "neutral"}>{a.is_active ? "Active" : "Deactivated"}</Badge>
            </div>
            <p className="text-xs text-muted">{a.email ?? "—"}</p>
            <p className="text-xs text-muted">
              {roleLabel(a.role)} · {districtName(a.district_id)}
            </p>
            {canCreate && a.id !== profile?.id && (
              <div className="flex flex-wrap gap-2 pt-1">
                <Button variant="secondary" disabled={toggle.isPending} onClick={() => setToggleTarget(a)}>
                  {a.is_active ? "Deactivate" : "Activate"}
                </Button>
                <Button variant="ghost" disabled={resend.isPending} onClick={() => resend.mutate(a)}>
                  Resend invite
                </Button>
              </div>
            )}
          </div>
        )}
      />

      {q.data && (
        <Pagination
          meta={q.data.meta}
          onPageChange={(p) => router.replace(p <= 1 ? "/authorities" : `/authorities?page=${p}`)}
        />
      )}

      <RadixDialog.Root open={createOpen} onOpenChange={setCreateOpen}>
        <RadixDialog.Portal>
          <RadixDialog.Overlay className="fixed inset-0 z-40 bg-black/50" />
          <RadixDialog.Content className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl bg-white p-6 shadow-lg focus:outline-none">
            <RadixDialog.Title className="text-lg font-semibold text-navy">Add official</RadixDialog.Title>
            <RadixDialog.Description className="mt-1 text-sm text-muted">
              They receive a single-use link to set their own password. No password is ever emailed.
            </RadixDialog.Description>

            <form className="mt-4 space-y-3" onSubmit={handleSubmit((v) => create.mutate(v))} noValidate>
              <Field label="Full name" error={errors.fullName?.message} {...register("fullName")} />
              <Field label="Email" type="email" error={errors.email?.message} {...register("email")} />

              <div>
                <label htmlFor="auth-role" className="mb-1.5 block text-sm font-medium text-ink">
                  Role
                </label>
                <Select id="auth-role" label="Role" className="w-full" {...register("role")}>
                  {roles.map((r) => (
                    <option key={r} value={r}>
                      {roleLabel(r)}
                    </option>
                  ))}
                </Select>
                {errors.role && <p className="mt-1 text-xs text-danger">{errors.role.message}</p>}
              </div>

              {needsDistrict ? (
                <div>
                  <label htmlFor="auth-district" className="mb-1.5 block text-sm font-medium text-ink">
                    District
                  </label>
                  <Select id="auth-district" label="District" className="w-full" {...register("districtId")}>
                    <option value="">Select a district</option>
                    {districts.data?.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </Select>
                  {errors.districtId && <p className="mt-1 text-xs text-danger">{errors.districtId.message}</p>}
                </div>
              ) : (
                !isSuper && <p className="text-xs text-muted">The account is created in your assigned district.</p>
              )}

              {createErr && (
                <div role="alert" className="space-y-1 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
                  <p>{createErr.message}</p>
                  {createErr.showReference && createErr.correlationId && <CopyReference correlationId={createErr.correlationId} />}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3">
                <RadixDialog.Close asChild>
                  <Button variant="secondary" disabled={create.isPending}>
                    Cancel
                  </Button>
                </RadixDialog.Close>
                <Button type="submit" disabled={create.isPending}>
                  {create.isPending ? "Working…" : "Create and send invitation"}
                </Button>
              </div>
            </form>
          </RadixDialog.Content>
        </RadixDialog.Portal>
      </RadixDialog.Root>

      <ConfirmDialog
        open={toggleTarget !== null}
        onOpenChange={(o) => {
          if (!o) setToggleTarget(null);
        }}
        pending={toggle.isPending}
        destructive={Boolean(toggleTarget?.is_active)}
        title={toggleTarget?.is_active ? `Deactivate ${toggleTarget.full_name}?` : `Activate ${toggleTarget?.full_name ?? "account"}?`}
        description={
          toggleTarget?.is_active
            ? "A deactivated account is immediately refused on its next API request and signed out."
            : "This restores portal access for the official in their assigned district."
        }
        confirmLabel={toggleTarget?.is_active ? "Deactivate account" : "Activate account"}
        onConfirm={() => {
          if (toggleTarget) toggle.mutate(toggleTarget);
        }}
      />
    </div>
  );
}

export default function AuthoritiesPage() {
  return (
    <Suspense fallback={null}>
      <AuthoritiesContent />
    </Suspense>
  );
}

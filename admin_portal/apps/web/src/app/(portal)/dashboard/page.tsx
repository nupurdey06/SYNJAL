"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { DashboardFor, DASHBOARD_ROLES, isDashboardRole } from "@/components/dashboards/registry";
import { DashboardHeader } from "@/components/dashboards/shared";
import { Select } from "@/components/ui/Select";
import { ErrorState } from "@/components/ui/states";
import { STALE_TIMES } from "@/hooks/useApi";
import { apiFetch } from "@/lib/api-client";
import { can, roleLabel } from "@/lib/permissions";
import { useAuth } from "@/providers/AuthProvider";
import type { District } from "@/types/domain";

function DashboardContent() {
  const { profile } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const canReadDistricts = can(profile, "districts:read");

  // /districts is scoped by the API: only fetch if the caller holds districts:read (contractors/operators do not).
  const districts = useQuery({
    queryKey: ["/districts"],
    enabled: Boolean(profile?.districtId) && canReadDistricts,
    staleTime: STALE_TIMES.reference,
    queryFn: async () => (await apiFetch<District[]>("/districts")).data,
  });

  if (!profile) return null;
  if (!isDashboardRole(profile.role)) {
    return <ErrorState message="Access denied: your account role has no portal dashboard." />;
  }

  // Only a Super Admin may preview another role's dashboard. For everyone else the query string is ignored;
  // the server enforces the real limits on every API call regardless.
  const canPreview = profile.role === "super_admin" && can(profile, "dashboard:system");
  const requested = params.get("view");
  const shown = canPreview && isDashboardRole(requested) ? requested : profile.role;
  const jurisdiction = profile.districtId
    ? (districts.data?.find((d) => d.id === profile.districtId)?.name ?? "Assigned district")
    : "All districts";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <DashboardHeader
          role={shown}
          jurisdiction={shown === profile.role ? jurisdiction : "All districts (preview)"}
          preview={shown !== profile.role}
        />
        {canPreview && (
          <label className="flex items-center gap-2 text-sm text-muted">
            View dashboard as
            <Select
              label="View dashboard as"
              value={shown}
              onChange={(e) => router.replace(e.target.value === profile.role ? "/dashboard" : `/dashboard?view=${e.target.value}`)}
            >
              {DASHBOARD_ROLES.map((r) => (
                <option key={r} value={r}>
                  {roleLabel(r)}
                </option>
              ))}
            </Select>
          </label>
        )}
      </div>
      <DashboardFor role={shown} />
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={null}>
      <DashboardContent />
    </Suspense>
  );
}

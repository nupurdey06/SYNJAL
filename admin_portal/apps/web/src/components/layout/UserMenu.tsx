"use client";

import * as Popover from "@radix-ui/react-popover";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, LogOut, UserCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { devSignOut } from "@/hooks/useDevSession";
import { apiFetch } from "@/lib/api-client";
import { DEV_AUTH_BYPASS } from "@/lib/dev-auth";
import { can, roleLabel } from "@/lib/permissions";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/providers/AuthProvider";
import type { District } from "@/types/domain";

export function UserMenu() {
  const router = useRouter();
  const { session, profile } = useAuth();
  const canReadDistricts = can(profile, "districts:read");
  const districts = useQuery({
    queryKey: ["/districts"],
    enabled: Boolean(profile?.districtId) && canReadDistricts,
    staleTime: 5 * 60_000,
    queryFn: async () => (await apiFetch<District[]>("/districts")).data,
  });

  const jurisdiction = !profile
    ? ""
    : profile.districtId
      ? (districts.data?.find((d) => d.id === profile.districtId)?.name ?? "Assigned district")
      : "All districts";

  async function signOut() {
    if (DEV_AUTH_BYPASS) devSignOut();
    else await supabase.auth.signOut();
    router.replace("/login");
  }

  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label="Account menu"
        className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-white transition hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-mint"
      >
        <UserCircle size={22} className="text-mint" aria-hidden />
        <span className="hidden text-left sm:block">
          <span className="block max-w-[11rem] truncate text-xs font-medium leading-tight text-white">
            {profile?.fullName ?? session?.user.email ?? profile?.email}
          </span>
          {profile && (
            <span className="block text-[11px] text-mint/80">
              {roleLabel(profile.role)} · {jurisdiction}
            </span>
          )}
        </span>
        <ChevronDown size={14} className="hidden text-mint/80 sm:block" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} className="z-50 w-64 rounded-xl border border-line bg-white p-2 text-ink shadow-md focus:outline-none">
          <div className="border-b border-line px-3 py-2">
            <p className="text-xs text-muted">Signed in as</p>
            <p className="truncate text-sm font-medium text-ink">{session?.user.email ?? profile?.email}</p>
            {profile && (
              <p className="mt-1 text-xs text-muted">
                {roleLabel(profile.role)} · {jurisdiction}
              </p>
            )}
            {DEV_AUTH_BYPASS && <p className="mt-1 text-xs text-warning">Development bypass: not a real session</p>}
          </div>
          <div className="pt-1">
            <Link href="/settings" className="block rounded-lg px-3 py-2 text-sm text-ink hover:bg-mint">
              Profile &amp; settings
            </Link>
            <button type="button" onClick={signOut} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink hover:bg-mint">
              <LogOut size={16} aria-hidden /> Sign out
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

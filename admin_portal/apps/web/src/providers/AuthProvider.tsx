"use client";

import type { Session } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState } from "react";
import { ApiError, apiFetch } from "@/lib/api-client";
import { devSignOut, useDevSession } from "@/hooks/useDevSession";
import { DEV_AUTH_BYPASS, DEV_BYPASS_WARNING } from "@/lib/dev-auth";
import { mapApiError } from "@/lib/errors";
import { parseBoundary, ProfileSchema } from "@/lib/schemas";
import { supabase } from "@/lib/supabase";
import type { Profile } from "@/types/domain";

interface AuthState {
  session: Session | null;
  /** true when signed in: a Supabase session, or the dev-only bypass. Use this (not `session`) for route gating. */
  authenticated: boolean;
  /** Trusted profile from the API (/auth/me). Null until loaded or when the account is not authorised. */
  profile: Profile | null;
  /** true while the session or profile is still loading. */
  loading: boolean;
  /** true when the API refused the account (not an authority user, deactivated, no jurisdiction). */
  denied: boolean;
  /** Specific refusal code from /auth/me (e.g. ACCOUNT_NOT_AUTHORISED, ACCOUNT_DEACTIVATED, NO_JURISDICTION). */
  deniedCode: string | null;
  deniedMessage: string | null;
  deniedCorrelationId: string | null;
  /** Set when the profile could not be loaded for a reason other than a refusal (e.g. API down). */
  profileError: string | null;
  profileErrorCorrelationId: string | null;
}

const AuthContext = createContext<AuthState>({
  session: null,
  authenticated: false,
  profile: null,
  loading: true,
  denied: false,
  deniedCode: null,
  deniedMessage: null,
  deniedCorrelationId: null,
  profileError: null,
  profileErrorCorrelationId: null,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const dev = useDevSession();

  useEffect(() => {
    if (DEV_AUTH_BYPASS) {
      console.warn(DEV_BYPASS_WARNING);
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setSessionLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setSessionLoading(false);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = DEV_AUTH_BYPASS ? (dev.signedIn ? "dev-bypass" : undefined) : session?.user.id;
  const me = useQuery({
    queryKey: ["auth-me", userId],
    enabled: Boolean(userId),
    retry: false,
    queryFn: async () => parseBoundary(ProfileSchema, (await apiFetch<Profile>("/auth/me")).data, "/auth/me"),
  });

  const apiErr = me.error instanceof ApiError ? me.error : null;
  const denied = Boolean(apiErr?.isForbidden);
  const deniedCode = denied ? (apiErr?.errorCode ?? null) : null;

  // On ACCOUNT_DEACTIVATED, sign out immediately and send the user to /login?reason=deactivated.
  useEffect(() => {
    if (deniedCode !== "ACCOUNT_DEACTIVATED") return;
    qc.clear();
    if (DEV_AUTH_BYPASS) {
      devSignOut();
      router.replace("/login?reason=deactivated");
    } else {
      void supabase.auth.signOut().then(() => {
        router.replace("/login?reason=deactivated");
      });
    }
  }, [deniedCode, qc, router]);

  const errInfo = me.error && !denied ? mapApiError(me.error) : null;
  const deniedInfo = denied ? mapApiError(me.error) : null;

  const value: AuthState = {
    session,
    authenticated: DEV_AUTH_BYPASS ? dev.signedIn : session !== null,
    profile: me.data ?? null,
    loading: (DEV_AUTH_BYPASS ? !dev.ready : sessionLoading) || (Boolean(userId) && me.isPending),
    denied,
    deniedCode,
    deniedMessage: deniedInfo?.message ?? null,
    deniedCorrelationId: deniedInfo?.correlationId ?? null,
    profileError: errInfo?.message ?? null,
    profileErrorCorrelationId: errInfo?.showReference ? (errInfo.correlationId ?? null) : null,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

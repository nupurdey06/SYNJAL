import { useQuery } from "@tanstack/react-query";
import { STALE_TIMES } from "@/hooks/useApi";
import { apiFetch } from "@/lib/api-client";
import { can } from "@/lib/permissions";
import { useAuth } from "@/providers/AuthProvider";
import type { District, Scheme } from "@/types/domain";

/** Schemes in the caller's jurisdiction (the API scopes them). */
export const useSchemes = () => {
  const { profile } = useAuth();
  return useQuery({
    queryKey: ["/schemes", "all"],
    enabled: can(profile, "schemes:read"),
    staleTime: STALE_TIMES.reference,
    queryFn: async () => (await apiFetch<Scheme[]>("/schemes?limit=100")).data,
  });
};

/** Districts in the caller's jurisdiction (the API scopes them). */
export const useDistricts = () => {
  const { profile } = useAuth();
  return useQuery({
    queryKey: ["/districts"],
    enabled: can(profile, "districts:read"),
    staleTime: STALE_TIMES.reference,
    queryFn: async () => (await apiFetch<District[]>("/districts")).data,
  });
};

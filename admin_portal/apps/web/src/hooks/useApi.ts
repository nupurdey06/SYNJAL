import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import type { PageMeta } from "@/types/api";

export type Params = Record<string, string | number | undefined>;

export const STALE_TIMES = {
  dashboard: 30_000,
  list: 15_000,
  reference: 5 * 60_000,
} as const;

export function withQuery(path: string, params: Params = {}): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") qs.set(k, String(v));
  const s = qs.toString();
  return s ? `${path}?${s}` : path;
}

/** Server-paginated list. Filters and page live in the query key, so each combination is cached separately. */
export function usePagedQuery<T>(path: string, params: Params, options?: { enabled?: boolean; staleTime?: number }) {
  return useQuery({
    queryKey: [path, params],
    enabled: options?.enabled ?? true,
    staleTime: options?.staleTime ?? STALE_TIMES.list,
    queryFn: async () => {
      const r = await apiFetch<T[]>(withQuery(path, params));
      return { rows: r.data, meta: r.meta as PageMeta };
    },
    placeholderData: keepPreviousData,
  });
}

export function useItemQuery<T>(path: string, enabled = true, staleTime: number = STALE_TIMES.dashboard) {
  return useQuery({
    queryKey: [path],
    enabled,
    staleTime,
    queryFn: async () => (await apiFetch<T>(path)).data,
  });
}

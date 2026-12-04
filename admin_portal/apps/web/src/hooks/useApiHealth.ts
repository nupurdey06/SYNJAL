import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";

export interface ApiHealth {
  status: "ok";
  service: string;
  timestamp: string;
  checks?: { supabaseAuth: "up" | "down" };
}

export function useApiHealth() {
  return useQuery({
    queryKey: ["api-health"],
    queryFn: async () => (await apiFetch<ApiHealth>("/health/ready")).data,
  });
}

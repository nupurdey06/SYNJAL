import { env } from '../../config/env.js';

export interface HealthStatus {
  status: 'ok';
  service: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface ReadinessStatus extends HealthStatus {
  checks: { supabaseAuth: 'up' | 'down' };
}

export const healthService = {
  liveness(): HealthStatus {
    return {
      status: 'ok',
      service: 'synjal-api',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  },

  async readiness(): Promise<{ ready: boolean; body: ReadinessStatus }> {
    let supabaseAuth: 'up' | 'down' = 'down';
    try {
      const res = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/health`, {
        headers: { apikey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY },
        signal: AbortSignal.timeout(10_000),
      });
      supabaseAuth = res.ok ? 'up' : 'down';
    } catch {
      supabaseAuth = 'down';
    }
    return { ready: supabaseAuth === 'up', body: { ...this.liveness(), checks: { supabaseAuth } } };
  },
};

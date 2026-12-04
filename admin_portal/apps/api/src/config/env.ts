import { z } from 'zod';
import { assertDevBypassSafe } from '../modules/auth/dev-auth-bypass.js';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  // DEV ONLY mock Super Admin auth. Only the exact string 'true' enables it; ignored/rejected in production.
  ENABLE_DEV_AUTH_BYPASS: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),

  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  DATABASE_URL: z.string().min(1).optional(),

  BREVO_API_KEY: z.string().min(1).optional(),
  BREVO_SENDER_EMAIL: z.string().email().optional(),
  BREVO_SENDER_NAME: z.string().optional(),

  WEB_BASE_URL: z.string().url().default('http://localhost:3000'),
  ESCALATION_WORKER_ENABLED: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),

  // Configurable escalation SLA thresholds (minutes): L1 = 5h, L2 = 48h.
  SLA_L1_MINUTES: z.coerce.number().int().positive().default(300),
  SLA_L2_MINUTES: z.coerce.number().int().positive().default(2880),
});

export type Env = z.infer<typeof schema>;

const parsed = schema.parse(process.env);
assertDevBypassSafe({ nodeEnv: parsed.NODE_ENV, flag: parsed.ENABLE_DEV_AUTH_BYPASS });
if (parsed.SLA_L2_MINUTES <= parsed.SLA_L1_MINUTES) {
  throw new Error('SLA_L2_MINUTES must be greater than SLA_L1_MINUTES');
}

if (parsed.NODE_ENV === 'production') {
  // Fail fast on a mis-deployed config rather than send invitation links to localhost or accept the wrong origins.
  const local = /localhost|127\.0\.0\.1/;
  if (local.test(parsed.WEB_BASE_URL)) throw new Error('WEB_BASE_URL must be the public portal URL in production');
  if (parsed.CORS_ORIGINS.split(',').some((o) => local.test(o) || o.trim() === '*')) throw new Error('CORS_ORIGINS must list only the public portal origin(s) in production');
  if (!parsed.BREVO_API_KEY || !parsed.BREVO_SENDER_EMAIL) throw new Error('BREVO_API_KEY and BREVO_SENDER_EMAIL are required in production (invitations are emailed)');
}

export const env: Env = parsed;

export const corsOrigins: string[] = env.CORS_ORIGINS.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

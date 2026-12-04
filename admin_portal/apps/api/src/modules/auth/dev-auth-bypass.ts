/**
 * DEVELOPMENT-ONLY mock Super Admin authentication. Completely separate from the real Supabase flow.
 *
 * The bypass is active only when ALL of these hold (checked server-side, never from client input):
 *   1. NODE_ENV === 'development' (production and test are always rejected)
 *   2. ENABLE_DEV_AUTH_BYPASS === 'true' in the server environment
 *   3. the TCP peer is a loopback address (127.0.0.1 / ::1)
 *   4. the bearer token equals the marker below
 *
 * The marker is not a credential: it only selects this code path. The identity (role, user ID, permissions) is
 * built here, on the server, and is never read from the request. When the bypass is off the marker is just an
 * invalid Supabase token and is rejected like any other.
 *
 * This module is pure (no env import) so it can be unit-tested with explicit config.
 */
import { ROLE_PERMISSIONS } from './permissions.js';
import type { AuthContext } from './auth.types.js';

export const DEV_BYPASS_TOKEN = 'synjal-dev-bypass';
export const DEV_BYPASS_USER_ID = '00000000-0000-4000-8000-00000000dead';

export interface DevBypassConfig {
  nodeEnv: string;
  flag: boolean;
}

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

export function isDevBypassActive({ nodeEnv, flag }: DevBypassConfig): boolean {
  return flag && nodeEnv === 'development';
}

/** Startup guard: a deployment that sets the flag in production must fail loudly, not silently ignore it. */
export function assertDevBypassSafe({ nodeEnv, flag }: DevBypassConfig): void {
  if (flag && nodeEnv === 'production') {
    throw new Error('ENABLE_DEV_AUTH_BYPASS must not be set when NODE_ENV=production. Refusing to start.');
  }
}

export function buildDevSuperAdminContext(): AuthContext {
  return {
    authUserId: DEV_BYPASS_USER_ID,
    profileId: DEV_BYPASS_USER_ID,
    email: 'xyz@gmail.com',
    fullName: 'Development Super Admin',
    role: 'super_admin',
    permissions: new Set(ROLE_PERMISSIONS.super_admin),
    districtId: null,
    devBypass: true,
  };
}

/** Returns the mock context if (and only if) every condition holds; otherwise null so the real flow runs. */
export function resolveDevBypass(
  config: DevBypassConfig,
  token: string,
  remoteAddress: string | undefined,
): AuthContext | null {
  if (!isDevBypassActive(config)) return null;
  if (token !== DEV_BYPASS_TOKEN) return null;
  if (!remoteAddress || !LOOPBACK.has(remoteAddress)) return null;
  return buildDevSuperAdminContext();
}

export const DEV_BYPASS_WARNING =
  '\n⚠️  SYNJAL DEV AUTH BYPASS IS ENABLED — every local request bearing the dev marker is treated as a mock Super Admin.\n' +
  '⚠️  Development only. Real Supabase authentication is NOT being used for those requests. Never enable in a deployment.\n';

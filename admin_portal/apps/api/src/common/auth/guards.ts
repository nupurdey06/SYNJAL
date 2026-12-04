import type { Request, RequestHandler } from 'express';
import { AppError } from '../errors/app-error.js';
import { env } from '../../config/env.js';
import { resolveDevBypass } from '../../modules/auth/dev-auth-bypass.js';
import { authService } from '../../modules/auth/auth.service.js';
import type { AuthContext } from '../../modules/auth/auth.types.js';
import type { Permission } from '../../modules/auth/permissions.js';

/** Validates the bearer token on every protected request and attaches the trusted context to req.auth. */
export const authenticate: RequestHandler = async (req, _res, next) => {
  const header = req.header('authorization') ?? '';
  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) throw AppError.unauthorized();
  // Dev-only mock Super Admin: inert unless NODE_ENV=development AND ENABLE_DEV_AUTH_BYPASS=true AND loopback peer.
  const dev = resolveDevBypass({ nodeEnv: env.NODE_ENV, flag: env.ENABLE_DEV_AUTH_BYPASS }, token, req.socket.remoteAddress);
  req.auth = dev ?? (await authService.authenticate(token));
  next();
};

/** Authorise by permission (never by role name). Must run after `authenticate`. */
export const requirePermission =
  (...required: Permission[]): RequestHandler =>
  (req, _res, next) => {
    const ctx = getAuth(req);
    if (!required.every((p) => ctx.permissions.has(p))) throw AppError.forbidden();
    next();
  };

export function getAuth(req: Request): AuthContext {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth;
}

/** District filter for queries: null means unrestricted (super admin). */
export const districtScope = (ctx: AuthContext): string | null => ctx.districtId;

/** True when the user may access data belonging to `districtId`. */
export const canAccessDistrict = (ctx: AuthContext, districtId: string | null | undefined): boolean =>
  ctx.districtId === null || (districtId != null && districtId === ctx.districtId);

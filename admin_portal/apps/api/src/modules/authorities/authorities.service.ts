import { AppError } from '../../common/errors/app-error.js';
import { canAccessDistrict } from '../../common/auth/guards.js';
import { rangeFor, toMeta } from '../../common/http/pagination.js';
import { env } from '../../config/env.js';
import { auditLogsRepository } from '../audit-logs/audit-logs.repository.js';
import type { AuthContext } from '../auth/auth.types.js';
import type { Role } from '../auth/permissions.js';
import { emailService, templates } from '../email/email.service.js';
import { authoritiesRepository, type AuthorityRow } from './authorities.repository.js';
import type { CreateAuthorityInput } from './authorities.schemas.js';

/** Roles a District Magistrate may create or manage: never super_admin or another district_magistrate. */
const DM_MANAGEABLE: readonly Role[] = ['municipality', 'contractor', 'officer', 'electricity_officer', 'operator'];
const redirectTo = () => `${env.WEB_BASE_URL.replace(/\/$/, '')}/reset-password`;

const canManage = (ctx: AuthContext, target: { role: string; district_id: string | null }) =>
  ctx.role === 'super_admin' || (ctx.role === 'district_magistrate' && DM_MANAGEABLE.includes(target.role as Role) && canAccessDistrict(ctx, target.district_id));

const audit = (ctx: AuthContext, action: string, targetId: string, districtId: string | null, details: Record<string, unknown>) =>
  auditLogsRepository.append({ actorUserId: ctx.profileId, actorRole: ctx.role, actorName: ctx.fullName, action, targetEntity: 'authority_profile', targetId, districtId, details });

export const authoritiesService = {
  async list(ctx: AuthContext, f: { page: number; limit: number }) {
    const { rows, total } = await authoritiesRepository.list(ctx.districtId, rangeFor(f));
    return { data: rows, meta: toMeta(f, total) };
  },

  async create(ctx: AuthContext, input: CreateAuthorityInput) {
    if (ctx.devBypass) throw AppError.forbidden('Disabled for the development bypass user', 'DEV_BYPASS_READ_ONLY');
    const districtId = input.role === 'super_admin' ? null : (ctx.role === 'district_magistrate' ? ctx.districtId : (input.districtId ?? null));
    if (input.role !== 'super_admin' && !districtId) throw AppError.badRequest('districtId is required for this role', 'DISTRICT_REQUIRED');
    if (!canManage(ctx, { role: input.role, district_id: districtId })) throw AppError.forbidden('You cannot create an account with this role or in this district', 'ROLE_NOT_ALLOWED');

    if ((await authoritiesRepository.emailTaken(input.email)) || (await authoritiesRepository.isFarmerEmail(input.email))) {
      throw AppError.conflict('This email address is already registered', 'EMAIL_IN_USE');
    }

    let created: { authUserId: string; link: string };
    try {
      created = await authoritiesRepository.createAuthUserWithLink(input.email, redirectTo());
    } catch {
      throw AppError.conflict('Could not create the account; the email may already have a login', 'AUTH_USER_NOT_CREATED');
    }
    let id: string;
    try {
      id = await authoritiesRepository.insert({ auth_user_id: created.authUserId, email: input.email, full_name: input.fullName, role: input.role, district_id: districtId, created_by: ctx.profileId });
    } catch (e) {
      await authoritiesRepository.deleteAuthUser(created.authUserId); // never leave a login without a profile
      throw e;
    }
    await audit(ctx, 'AUTHORITY_CREATED', id, districtId, { role: input.role });
    const mail = await emailService.send({ email: input.email, name: input.fullName }, 'Your SYNJAL portal account', templates.invitation(input.fullName, input.role, created.link));
    await audit(ctx, mail.sent ? 'INVITATION_SENT' : 'INVITATION_FAILED', id, districtId, { reason: mail.reason ?? null });
    // The account exists either way; a failed email is reported so it can be retried via POST /authorities/:id/invite.
    return { id, email: input.email, role: input.role, districtId, invitationSent: mail.sent, invitationFailure: mail.reason ?? null };
  },

  async resendInvitation(ctx: AuthContext, id: string) {
    const target = await this.requireManageable(ctx, id);
    if (!target.email) throw AppError.badRequest('Account has no email address');
    const link = await authoritiesRepository.recoveryLink(target.email, redirectTo());
    const mail = await emailService.send({ email: target.email, name: target.full_name }, 'Your SYNJAL portal account', templates.invitation(target.full_name, target.role, link));
    await audit(ctx, mail.sent ? 'INVITATION_SENT' : 'INVITATION_FAILED', id, target.district_id, { reason: mail.reason ?? null, resend: true });
    return { invitationSent: mail.sent, invitationFailure: mail.reason ?? null };
  },

  async setActive(ctx: AuthContext, id: string, isActive: boolean) {
    if (id === ctx.profileId) throw AppError.badRequest('You cannot change your own activation', 'SELF_CHANGE');
    const target = await this.requireManageable(ctx, id);
    await authoritiesRepository.setActive(id, isActive);
    await audit(ctx, isActive ? 'AUTHORITY_ACTIVATED' : 'AUTHORITY_DEACTIVATED', id, target.district_id, {});
    return { id, isActive };
  },

  /** 404 (not 403) when the target is outside the caller's jurisdiction, so existence is not leaked. */
  async requireManageable(ctx: AuthContext, id: string): Promise<AuthorityRow> {
    if (ctx.devBypass) throw AppError.forbidden('Disabled for the development bypass user', 'DEV_BYPASS_READ_ONLY');
    const target = await authoritiesRepository.findById(id);
    if (!target || !canAccessDistrict(ctx, target.district_id)) throw AppError.notFound('Account not found');
    if (!canManage(ctx, target)) throw AppError.forbidden('You cannot manage this account', 'ROLE_NOT_ALLOWED');
    return target;
  },
};

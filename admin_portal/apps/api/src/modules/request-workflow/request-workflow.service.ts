import { AppError } from '../../common/errors/app-error.js';
import { canAccessDistrict } from '../../common/auth/guards.js';
import { env } from '../../config/env.js';
import { supabaseAdmin } from '../../lib/supabase.js';
import { auditLogsRepository } from '../audit-logs/audit-logs.repository.js';
import type { AuthContext } from '../auth/auth.types.js';
import type { Permission } from '../auth/permissions.js';
import { emailService, templates } from '../email/email.service.js';
import { authoritiesRepository } from '../authorities/authorities.repository.js';
import { authoritiesService } from '../authorities/authorities.service.js';
import { requestsRepository } from '../irrigation-requests/irrigation-requests.repository.js';
import { canViewRow, SECTOR_ROLES } from '../irrigation-requests/visibility.js';
import { schemesRepository } from '../schemes/schemes.repository.js';
import type { WorkflowInput } from './request-workflow.schemas.js';

/** Permission each step needs. The SQL function additionally checks the actor against the request (assigned DM, named officer, district). */
const NEEDS: Record<WorkflowInput['action'], Permission> = {
  ASSIGN_DM: 'requests:assign', ASSIGN_SECTOR: 'requests:review', VERIFY: 'requests:review', SEND_BACK: 'requests:review', COMPLETE_WORK: 'requests:execute',
};

const DB_ERRORS: Record<string, [number, string, string]> = {
  INVALID_STAGE: [409, 'INVALID_STAGE', 'This step is not available at the request\'s current stage'],
  INVALID_TARGET: [400, 'INVALID_TARGET', 'That official is not eligible for this request'],
  FORBIDDEN_ACTION: [403, 'FORBIDDEN_ACTION', 'You are not allowed to perform this step on this request'],
  NOTE_REQUIRED: [400, 'NOTE_REQUIRED', 'A note is required'],
  REQUEST_NOT_FOUND: [404, 'NOT_FOUND', 'Request not found'],
};

async function load(ctx: AuthContext, id: string) {
  const row = await requestsRepository.findById(id);
  const scheme = row?.scheme_id ? await schemesRepository.findById(row.scheme_id) : null;
  // The dev-only mock user has no database identity and never writes.
  if (ctx.devBypass) throw AppError.forbidden('Disabled for the development bypass user', 'DEV_BYPASS_READ_ONLY');
  if (!row || !canAccessDistrict(ctx, scheme?.district_id) || !canViewRow(ctx, row)) throw AppError.notFound('Request not found');
  return { row, districtId: scheme?.district_id ?? null };
}

type Official = { id: string; auth_user_id: string; full_name: string; email: string | null; role: string };

/** Active officials of one district with the given roles, whose Supabase Auth login still exists. */
async function eligibleOfficials(districtId: string, roles: readonly string[]) {
  const { data, error } = await supabaseAdmin.from('authority_profiles').select('id, auth_user_id, full_name, email, role').in('role', [...roles]).eq('district_id', districtId).eq('is_active', true);
  if (error) throw error;
  const { data: district } = await supabaseAdmin.from('districts').select('name').eq('id', districtId).maybeSingle();
  const districtName = (district as { name: string } | null)?.name ?? districtId;
  // Only an explicit "not found" excludes someone; the database re-checks eligibility when the assignment is submitted anyway.
  const checked = await Promise.all(((data ?? []) as Official[]).map(async (o) => {
    const { error: authErr } = await supabaseAdmin.auth.admin.getUserById(o.auth_user_id);
    return authErr && (authErr as { status?: number }).status === 404 ? null : { id: o.id, full_name: o.full_name, email: o.email, role: o.role, districtId, districtName };
  }));
  return checked.filter((o): o is NonNullable<typeof o> => o !== null);
}

export const requestWorkflowService = {
  async step(ctx: AuthContext, id: string, input: WorkflowInput, meta: { ip?: string; correlationId: string }) {
    if (!ctx.permissions.has(NEEDS[input.action])) throw AppError.forbidden();
    const { row, districtId } = await load(ctx, id);
    let target: string | null = null;
    let account: { created: boolean; invitationSent: boolean } | null = null;
    if (input.action === 'ASSIGN_DM' || input.action === 'ASSIGN_SECTOR') {
      const resolved = await this.resolveAssignee(ctx, input, row, districtId);
      target = resolved.id;
      account = resolved.account;
    }
    const subject = 'subject' in input ? (input.subject || null) : null;
    const { data, error } = await supabaseAdmin.rpc('portal_workflow_step', {
      p_request_id: id, p_action: input.action, p_actor_id: ctx.profileId, p_actor_name: ctx.fullName, p_actor_role: ctx.role,
      p_actor_district: ctx.districtId, p_target: target, p_note: 'note' in input ? (input.note ?? null) : null, p_subject: subject,
      p_ip: meta.ip ?? null, p_correlation_id: meta.correlationId,
    });
    if (error) {
      const hit = Object.entries(DB_ERRORS).find(([k]) => error.message.includes(k));
      if (hit) throw new AppError(hit[1][0], hit[1][1], hit[1][2]);
      throw error;
    }
    const result = data as { stage: string; status: string };
    // The assignment is already committed; nothing in the notification may turn it into an error.
    if (target && (input.action === 'ASSIGN_DM' || input.action === 'ASSIGN_SECTOR')) await this.notifyAssignee(ctx, id, target, subject, meta.correlationId).catch(() => undefined);
    return { ...result, ...(account ? { accountCreated: account.created, invitationSent: account.invitationSent } : {}) };
  },

  /**
   * Turns the form into an official's id. An existing id is used as is (the database re-checks eligibility). A typed name + email
   * matches an existing account by email, or creates one through the normal invitation flow. The stage is checked BEFORE any account is
   * created so a rejected step never leaves a stray account behind. The role/district of a new account are decided here, not by the browser.
   */
  async resolveAssignee(ctx: AuthContext, input: Extract<WorkflowInput, { action: 'ASSIGN_DM' | 'ASSIGN_SECTOR' }>, row: { workflow_stage: string | null; status: string; assigned_dm_id: string | null }, districtId: string | null) {
    const dm = input.action === 'ASSIGN_DM';
    const stage = row.workflow_stage ?? 'new';
    if (dm ? !['new', 'assigned_to_dm'].includes(stage) || !['submitted', 'under_review'].includes(row.status) : !['dm_approved', 'sector_assigned'].includes(stage)) throw new AppError(409, 'INVALID_STAGE', DB_ERRORS.INVALID_STAGE![2]);
    if (!dm && ctx.role !== 'super_admin' && row.assigned_dm_id !== ctx.profileId) throw AppError.forbidden('You are not allowed to perform this step on this request', 'FORBIDDEN_ACTION');
    const existingId = dm ? (input as { districtMagistrateId?: string }).districtMagistrateId : (input as { officerId?: string }).officerId;
    if (existingId) return { id: existingId, account: null };
    if (!districtId) throw AppError.badRequest('This request has no district, so an official cannot be assigned', 'INVALID_TARGET');

    const role = dm ? 'district_magistrate' : (input as { role?: string }).role!;
    const email = input.email!;
    const found = await authoritiesRepository.findByEmail(email);
    if (found) {
      if (!found.is_active || found.role !== role || found.district_id !== districtId) {
        throw AppError.conflict('That email already belongs to an account with a different role or district, or one that is deactivated', 'EMAIL_IN_USE');
      }
      return { id: found.id, account: { created: false, invitationSent: false } };
    }
    if (!ctx.permissions.has('authorities:create')) throw AppError.forbidden('You cannot create accounts', 'FORBIDDEN');
    const created = await authoritiesService.create(ctx, { email, fullName: input.fullName!, role: role as never, districtId });
    return { id: created.id, account: { created: true, invitationSent: created.invitationSent } };
  },

  /** Best effort, after the assignment is saved. The outcome is audited. "Sent" means Brevo accepted it, not that it was delivered. */
  async notifyAssignee(ctx: AuthContext, requestId: string, assigneeId: string, subjectLine: string | null, correlationId: string) {
    const { row, districtId } = await load(ctx, requestId);
    const { data } = await supabaseAdmin.from('authority_profiles').select('email, full_name').eq('id', assigneeId).maybeSingle();
    const person = data as { email: string | null; full_name: string } | null;
    if (!person?.email) return;
    const ticket = row.request_category === 'electricity';
    const kind = ticket ? 'ticket' : 'request';
    const link = `${env.WEB_BASE_URL.replace(/\/$/, '')}/irrigation-requests/${encodeURIComponent(requestId)}`;
    const mail = await emailService.send({ email: person.email, name: person.full_name }, subjectLine || `SYNJAL: ${kind} ${requestId} assigned to you`,
      templates.assignment(person.full_name, requestId, kind, row.crop_name, link));
    await auditLogsRepository.append({
      actorUserId: ctx.profileId, actorRole: ctx.role, actorName: ctx.fullName, action: mail.sent ? 'ASSIGNMENT_EMAIL_SENT' : 'ASSIGNMENT_EMAIL_FAILED',
      targetEntity: 'irrigation_request', targetId: requestId, districtId, details: { assignee: assigneeId, reason: mail.reason ?? null, correlationId },
    });
  },

  /** Active District Magistrates of the request's own district (the district comes from the request's scheme). Super Admin only. */
  async assignableDms(ctx: AuthContext, id: string) {
    if (!ctx.permissions.has('requests:assign')) throw AppError.forbidden();
    const { districtId } = await load(ctx, id);
    return districtId ? eligibleOfficials(districtId, ['district_magistrate']) : [];
  },

  /** Active sector officials of the request's district, for the assigned DM's "assign sector" form. */
  async assignableOfficers(ctx: AuthContext, id: string) {
    if (!ctx.permissions.has('requests:review')) throw AppError.forbidden();
    const { row, districtId } = await load(ctx, id);
    if (ctx.role !== 'super_admin' && row.assigned_dm_id !== ctx.profileId) throw AppError.notFound('Request not found');
    return districtId ? eligibleOfficials(districtId, SECTOR_ROLES) : [];
  },
};

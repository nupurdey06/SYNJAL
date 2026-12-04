import { env } from '../../config/env.js';

export interface EmailResult { sent: boolean; reason?: string }

/** Brevo transactional email (server only). Never throws: callers record the outcome, a failed email must not undo a successful action. */
export const emailService = {
  async send(to: { email: string; name?: string }, subject: string, htmlContent: string): Promise<EmailResult> {
    if (!env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) return { sent: false, reason: 'EMAIL_NOT_CONFIGURED' };
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender: { email: env.BREVO_SENDER_EMAIL, name: env.BREVO_SENDER_NAME ?? 'SYNJAL' }, to: [to], subject, htmlContent }),
        signal: AbortSignal.timeout(10_000),
      });
      return res.ok ? { sent: true } : { sent: false, reason: `BREVO_HTTP_${res.status}` };
    } catch {
      return { sent: false, reason: 'BREVO_UNREACHABLE' };
    }
  },
};

const esc = (s: string | null | undefined) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const templates = {
  invitation: (name: string, role: string, link: string) =>
    `<p>Hello ${esc(name)},</p><p>You have been given a <b>${esc(role.replace(/_/g, ' '))}</b> account on the SYNJAL authority portal.</p>` +
    `<p><a href="${esc(link)}">Set your password and sign in</a>. The link is single-use and expires.</p><p>If you did not expect this, ignore this email.</p>`,
  assignment: (dmName: string, requestId: string, kind: 'ticket' | 'request', subject: string, link: string) =>
    `<p>Hello ${esc(dmName)},</p><p>A ${kind} (<b>${esc(requestId)}</b>: ${esc(subject)}) has been assigned to you for review in the SYNJAL portal.</p><p><a href="${esc(link)}">Open it</a></p>`,
  escalation: (level: number, requestId: string, farmerName: string, hours: number) =>
    `<p>Irrigation request <b>${esc(requestId)}</b> from ${esc(farmerName)} has had no decision for over ${hours} hours and has been escalated (Level ${level}).</p><p>Please review it in the SYNJAL portal.</p>`,
};

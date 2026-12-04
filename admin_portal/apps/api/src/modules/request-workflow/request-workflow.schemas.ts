import { z } from 'zod';
import { SECTOR_ROLES } from '../irrigation-requests/visibility.js';

/** Subject line for the assignment email and the request history. Control characters are removed so it can never break a header. */
const subject = z.string().trim().max(150).transform((v) => v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()).optional();

/** An assignee is either an existing official (by id) or a person typed in by name and email (account created if new). */
const person = { fullName: z.string().trim().min(2).max(120).optional(), email: z.string().trim().toLowerCase().email().max(254).optional() };

export const workflowSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('ASSIGN_DM'), districtMagistrateId: z.string().uuid().optional(), fullName: person.fullName, email: person.email, subject }),
  z.object({ action: z.literal('ASSIGN_SECTOR'), officerId: z.string().uuid().optional(), fullName: person.fullName, email: person.email, role: z.enum(SECTOR_ROLES).optional(), subject }),
  z.object({ action: z.literal('COMPLETE_WORK'), note: z.string().trim().min(3, 'Describe the work done').max(2000) }),
  z.object({ action: z.literal('VERIFY'), note: z.string().trim().max(1000).optional() }),
  z.object({ action: z.literal('SEND_BACK'), note: z.string().trim().min(3, 'Say what must be redone').max(1000) }),
]).superRefine((v, ctx) => {
  if (v.action !== 'ASSIGN_DM' && v.action !== 'ASSIGN_SECTOR') return;
  const id = v.action === 'ASSIGN_DM' ? v.districtMagistrateId : v.officerId;
  const typed = Boolean(v.fullName && v.email && (v.action === 'ASSIGN_DM' || v.role));
  if (!id && !typed) ctx.addIssue({ code: 'custom', message: v.action === 'ASSIGN_DM' ? 'Provide the official\'s name and email' : 'Provide the official\'s name, email and role' });
});
export type WorkflowInput = z.infer<typeof workflowSchema>;
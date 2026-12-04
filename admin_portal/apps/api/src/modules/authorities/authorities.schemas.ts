import { z } from 'zod';
import { ROLES } from '../auth/permissions.js';

export const createAuthoritySchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  fullName: z.string().trim().min(2).max(120),
  role: z.enum(ROLES),
  districtId: z.string().min(1).max(64).optional(),
});
export const activeSchema = z.object({ isActive: z.boolean() });
export type CreateAuthorityInput = z.infer<typeof createAuthoritySchema>;

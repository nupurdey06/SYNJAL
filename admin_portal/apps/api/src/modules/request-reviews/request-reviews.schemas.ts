import { z } from 'zod';

/** Decision DTO. REJECTED needs a reason; APPROVED may override the allocation (defaults to what the farmer asked for). */
export const decisionSchema = z.discriminatedUnion('decision', [
  z.object({
    decision: z.literal('APPROVED'),
    allocatedHours: z.number().positive().max(24 * 31).optional(),
    allocatedVolumeLitres: z.number().positive().max(1e9).optional(),
    remarks: z.string().trim().max(1000).optional(),
  }),
  z.object({ decision: z.literal('REJECTED'), reason: z.string().trim().min(3, 'A reason is required').max(1000) }),
  z.object({ decision: z.literal('REVIEWED_NO_CHANGE'), note: z.string().trim().max(1000).optional() }),
]);
export type DecisionInput = z.infer<typeof decisionSchema>;

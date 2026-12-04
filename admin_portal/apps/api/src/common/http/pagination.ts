import { z } from 'zod';
import type { PageMeta } from './envelope.js';

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const rangeFor = ({ page, limit }: { page: number; limit: number }) => ({
  from: (page - 1) * limit,
  to: page * limit - 1,
});

export const toMeta = (p: { page: number; limit: number }, total: number | null): PageMeta => ({ ...p, total: total ?? 0 });

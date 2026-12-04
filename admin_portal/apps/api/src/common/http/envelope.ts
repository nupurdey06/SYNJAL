import type { Response } from 'express';

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
}

/** Standard success envelope: { success: true, data, meta? } */
export function sendSuccess<T>(res: Response, data: T, meta?: PageMeta, statusCode = 200): void {
  res.status(statusCode).json(meta ? { success: true, data, meta } : { success: true, data });
}

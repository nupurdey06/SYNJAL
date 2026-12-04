import type { Request } from 'express';
import type { ZodTypeAny, z } from 'zod';

/** Parses and validates req.query / req.params. Throws a ZodError handled by the error handler. */
export const parseQuery = <S extends ZodTypeAny>(schema: S, req: Request): z.infer<S> => schema.parse(req.query);
export const parseParams = <S extends ZodTypeAny>(schema: S, req: Request): z.infer<S> => schema.parse(req.params);

/** Strips characters that have meaning in PostgREST filter syntax so user text cannot alter a filter. */
export const safeSearch = (q: string): string => q.replace(/[,()%*\\:."'`]/g, ' ').trim().slice(0, 64);

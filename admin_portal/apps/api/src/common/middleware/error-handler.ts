import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../errors/app-error.js';

function body(statusCode: number, errorCode: string, message: string, correlationId: string) {
  return { success: false, statusCode, errorCode, message, correlationId, timestamp: new Date().toISOString() };
}

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json(body(404, 'NOT_FOUND', `Route ${req.method} ${req.path} not found`, req.correlationId));
};

/** Centralized error responses. Internal details are logged, never returned. */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.statusCode).json(body(err.statusCode, err.errorCode, err.message, req.correlationId));
    return;
  }
  if (err instanceof ZodError) {
    const message = err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ');
    res.status(400).json(body(400, 'VALIDATION_ERROR', message, req.correlationId));
    return;
  }
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json(body(400, 'INVALID_JSON', 'Request body is not valid JSON', req.correlationId));
    return;
  }
  console.error(`[${req.correlationId}] Unhandled error:`, err);
  res.status(500).json(body(500, 'INTERNAL_ERROR', 'An unexpected error occurred', req.correlationId));
};

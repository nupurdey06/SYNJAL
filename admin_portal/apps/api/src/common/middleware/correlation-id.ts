import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

const HEADER = 'x-correlation-id';

/** Attaches a correlation ID to every request/response for tracing and audit logs. */
export const correlationId: RequestHandler = (req, res, next) => {
  const incoming = req.header(HEADER);
  req.correlationId = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
  res.setHeader(HEADER, req.correlationId);
  next();
};

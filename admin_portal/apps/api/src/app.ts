import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { corsOrigins, env } from './config/env.js';
import { correlationId } from './common/middleware/correlation-id.js';
import { errorHandler, notFoundHandler } from './common/middleware/error-handler.js';
import { apiRouter } from './routes.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // Behind a hosting proxy (Render, etc.) the real client IP is in X-Forwarded-For; needed for rate limits and audit IPs.
  if (env.NODE_ENV === 'production') app.set('trust proxy', 1);
  app.use(correlationId);
  app.use(helmet());
  app.use(cors({ origin: corsOrigins, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  // Blunt abuse protection; real access control is the auth middleware. Health checks are exempt so orchestrators never get throttled.
  if (env.NODE_ENV === 'production') {
    app.use('/api/v1', rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false, skip: (req) => req.path.startsWith('/health'),
      handler: (_req, res) => { res.status(429).json({ success: false, statusCode: 429, errorCode: 'RATE_LIMITED', message: 'Too many requests, please slow down', timestamp: new Date().toISOString() }); } }));
  }

  app.use('/api/v1', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

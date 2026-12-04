import { Router } from 'express';
import { authRouter } from './modules/auth/auth.routes.js';
import { buildOpenApiSpec } from './docs/openapi.js';
import { env } from './config/env.js';
import { catalogRouter } from './modules/catalog.routes.js';
import { healthRouter } from './modules/health/health.routes.js';

/** Mounts every module router under /api/v1. Add new modules here. */
export const apiRouter = Router();

apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/', catalogRouter);

// API description for tooling. Not exposed in production.
if (env.NODE_ENV !== 'production') {
  apiRouter.get('/openapi.json', (_req, res) => {
    res.json(buildOpenApiSpec());
  });
}

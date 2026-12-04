import { Router } from 'express';
import { healthController } from './health.controller.js';

export const healthRouter = Router();

healthRouter.get('/', healthController.liveness);
healthRouter.get('/live', healthController.liveness); // alias used by orchestrators/docs
healthRouter.get('/ready', healthController.readiness);

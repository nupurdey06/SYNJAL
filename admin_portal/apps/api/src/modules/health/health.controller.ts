import type { Request, Response } from 'express';
import { sendSuccess } from '../../common/http/envelope.js';
import { healthService } from './health.service.js';

export const healthController = {
  liveness(_req: Request, res: Response): void {
    sendSuccess(res, healthService.liveness());
  },

  async readiness(_req: Request, res: Response): Promise<void> {
    const { ready, body } = await healthService.readiness();
    sendSuccess(res, body, undefined, ready ? 200 : 503);
  },
};

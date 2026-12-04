import { Router } from 'express';
import { authenticate, getAuth } from '../../common/auth/guards.js';
import { sendSuccess } from '../../common/http/envelope.js';

export const authRouter = Router();

/** The caller's trusted identity, role, permissions and jurisdiction. The web app uses it for UX gating only. */
authRouter.get('/me', authenticate, (req, res) => {
  const ctx = getAuth(req);
  sendSuccess(res, {
    id: ctx.profileId,
    email: ctx.email,
    fullName: ctx.fullName,
    role: ctx.role,
    permissions: [...ctx.permissions],
    districtId: ctx.districtId,
  });
});

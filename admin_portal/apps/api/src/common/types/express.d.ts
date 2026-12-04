import type { AuthContext } from '../../modules/auth/auth.types.js';

declare global {
  namespace Express {
    interface Request {
      correlationId: string;
      auth?: AuthContext;
    }
  }
}

export {};

import { createApp } from './app.js';
import { env } from './config/env.js';
import { startEscalationWorker } from './modules/escalation/escalation.service.js';
import { DEV_BYPASS_WARNING, isDevBypassActive } from './modules/auth/dev-auth-bypass.js';

const server = createApp().listen(env.PORT, () => {
  if (isDevBypassActive({ nodeEnv: env.NODE_ENV, flag: env.ENABLE_DEV_AUTH_BYPASS })) console.warn(DEV_BYPASS_WARNING);
  if (env.ESCALATION_WORKER_ENABLED) { startEscalationWorker(); console.log('Escalation worker started'); }
  console.log(`SYNJAL API (${env.NODE_ENV}) listening on http://localhost:${env.PORT}/api/v1`);
});

// Render/containers send SIGTERM on deploy: stop accepting connections and let in-flight requests finish.
for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, () => {
    console.log(`${sig} received, shutting down`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}

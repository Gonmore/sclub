import cron from 'node-cron';
import { env } from '../config/env.js';
import { generateSessions, autoClose } from './attendance.jobs.js';
import { purgeOauthStates } from './maintenance.jobs.js';

export function startScheduler(app: { log: { info: (m: string) => void; error: (m: string) => void } }) {
  if (!env.JOBS_ENABLED) return;
  cron.schedule('0 3 * * *', async () => {
    try { await generateSessions(); } catch (e) { app.log.error(`generateSessions failed: ${String(e)}`); }
  });
  cron.schedule('*/5 * * * *', async () => {
    try { await autoClose(); } catch (e) { app.log.error(`autoClose failed: ${String(e)}`); }
  });
  app.log.info('Attendance scheduler started');
  cron.schedule('0 4 * * *', async () => {
    try { await purgeOauthStates(); } catch (e) { app.log.error(`purgeOauthStates failed: ${String(e)}`); }
  });
}
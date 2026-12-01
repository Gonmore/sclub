import 'dotenv/config';
import { env } from './config/env.js';
import { buildApp } from './app.js';
import { closeDb } from './db/client.js';
import { startScheduler } from './jobs/scheduler.js';

async function main() {
  const app = await buildApp();
  startScheduler(app);
  const close = async () => {
    await app.close().catch(() => {});
    await closeDb().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', close);
  process.on('SIGTERM', close);
  await app.listen({ port: env.API_PORT, host: env.API_HOST });
  app.log.info(`SClub API listening on ${env.API_HOST}:${env.API_PORT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

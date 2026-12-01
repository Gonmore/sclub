import { sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { db } from '../../db/client.js';

export const healthRoutes: FastifyPluginAsync = async (app) => {
  app.get('/health', async (_req, reply) => {
    try {
      await db.execute(sql`select 1`);
      return reply.send({ status: 'ok', db: 'up', version: process.env.APP_VERSION ?? 'dev' });
    } catch {
      return reply.status(503).send({ status: 'error', db: 'down', version: process.env.APP_VERSION ?? 'dev' });
    }
  });
};

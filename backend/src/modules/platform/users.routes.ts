import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { users } from '../../db/schema/platform.js';
import { AppError } from '../../lib/errors.js';
import { hashPassword } from '../../lib/crypto.js';
import { authenticate, requirePlatformAdmin } from '../../plugins/auth.js';
import { resetPasswordSchema } from './tenants.schemas.js';

export const platformUsersRoutes: FastifyPluginAsync = async (app) => {
  app.post('/:id/reset-password', { preHandler: [authenticate, requirePlatformAdmin] }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = resetPasswordSchema.parse(req.body);
    const user = await db.query.users.findFirst({ where: eq(users.id, id) });
    if (!user) throw new AppError('NOT_FOUND', 404, 'User not found');
    const passwordHash = await hashPassword(body.temporaryPassword);
    await db.update(users).set({ passwordHash, mustChangePassword: true }).where(eq(users.id, id));
    return reply.status(204).send();
  });
};

import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { users } from '../db/schema/platform.js';
import { AppError } from '../lib/errors.js';
import { verifyAccessToken } from '../lib/jwt.js';

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: {
      id: string;
      email: string;
      fullName: string;
      isPlatformAdmin: boolean;
      mustChangePassword: boolean;
      isActive: boolean;
    };
  }
}

export async function authenticate(req: FastifyRequest, _reply: FastifyReply) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw new AppError('UNAUTHENTICATED', 401, 'Authentication required');
  const token = header.slice(7);
  let payload;
  try {
    payload = await verifyAccessToken(token);
  } catch {
    throw new AppError('UNAUTHENTICATED', 401, 'Invalid or expired token');
  }
  const user = await db.query.users.findFirst({ where: eq(users.id, payload.sub) });
  if (!user || !user.isActive) throw new AppError('UNAUTHENTICATED', 401, 'User not found or disabled');
  req.authUser = {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    isPlatformAdmin: user.isPlatformAdmin,
    mustChangePassword: user.mustChangePassword,
    isActive: user.isActive,
  };
}

export async function requirePlatformAdmin(req: FastifyRequest, _reply: FastifyReply) {
  if (!req.authUser?.isPlatformAdmin) throw new AppError('FORBIDDEN', 403, 'Platform admin required');
}

export async function requirePasswordChanged(req: FastifyRequest, _reply: FastifyReply) {
  if (req.authUser?.mustChangePassword) {
    throw new AppError('PASSWORD_CHANGE_REQUIRED', 403, 'Password change required');
  }
}

export const authPlugin: FastifyPluginAsync = async (app) => {
  app.decorate('authenticate', authenticate);
  app.decorate('requirePlatformAdmin', requirePlatformAdmin);
  app.decorate('requirePasswordChanged', requirePasswordChanged);
};

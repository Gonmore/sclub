import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { AppError } from '../../lib/errors.js';
import { authenticate, requirePasswordChanged } from '../../plugins/auth.js';
import { loginSchema, passwordChangeSchema } from './auth.schemas.js';
import * as svc from './auth.service.js';

function cookieOpts(expires?: Date) {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAMESITE as 'lax' | 'strict' | 'none',
    domain: env.COOKIE_DOMAIN || undefined,
    path: '/api/v1/auth',
    expires,
  };
}

export const authRoutes: FastifyPluginAsync = async (app) => {
  app.post('/login', {
    config: { rateLimit: { max: env.RATE_LIMIT_AUTH_PER_MIN, timeWindow: '1 minute' } },
    schema: { body: loginSchema },
  }, async (req, reply) => {
    const { email, password } = req.body as z.infer<typeof loginSchema>;
    const meta = { ip: req.ip, userAgent: req.headers['user-agent'] };
    const result = await svc.loginLocal(email, password, meta);
    reply.setCookie(env.REFRESH_COOKIE_NAME, result.refreshToken, cookieOpts(result.refreshExpiresAt));
    return reply.send({ accessToken: result.accessToken, expiresIn: result.expiresIn, user: result.user });
  });

  app.post('/refresh', async (req, reply) => {
    const raw = req.cookies[env.REFRESH_COOKIE_NAME];
    const meta = { ip: req.ip, userAgent: req.headers['user-agent'] };
    const result = await svc.rotateRefresh(raw, meta);
    reply.setCookie(env.REFRESH_COOKIE_NAME, result.refreshToken, cookieOpts(result.refreshExpiresAt));
    return reply.send({ accessToken: result.accessToken, expiresIn: result.expiresIn });
  });

  app.post('/logout', async (req, reply) => {
    const raw = req.cookies[env.REFRESH_COOKIE_NAME];
    await svc.logout(raw);
    reply.clearCookie(env.REFRESH_COOKIE_NAME, { path: '/api/v1/auth', domain: env.COOKIE_DOMAIN || undefined });
    return reply.status(204).send();
  });

  app.post('/password', { preHandler: [authenticate] }, async (req, reply) => {
    const body = passwordChangeSchema.parse(req.body);
    const user = req.authUser!;
    await svc.changePassword(user.id, body.currentPassword, body.newPassword, { ip: req.ip, userAgent: req.headers['user-agent'] });
    return reply.status(204).send();
  });

  app.get('/google/start', async (req, reply) => {
    const q = z.object({ returnTo: z.string().optional() }).parse(req.query);
    const url = await svc.startGoogleOAuth(q.returnTo);
    return reply.redirect(url);
  });

  app.get('/google/callback', async (req, reply) => {
    const q = z.object({ code: z.string().optional(), state: z.string().optional(), error: z.string().optional() }).parse(req.query);
    const returnTo = '/';
    if (q.error || !q.code || !q.state) {
      return reply.redirect(`${env.WEB_ORIGIN}/auth/callback?status=error&code=OAUTH_CANCELLED`);
    }
const result = await svc.handleGoogleCallback(q.code, q.state, { ip: req.ip, userAgent: req.headers['user-agent'] });
    if (!result.ok) {
      return reply.redirect(`${env.WEB_ORIGIN}/auth/callback?status=error&code=${encodeURIComponent(result.code)}`);
    }
    if ('token' in result && result.token) {
      const linked = (result as any).athleteId ? '1' : '0';
      const path = (result as any).purpose === 'absence_request' ? '/a/justify/form' : (result as any).purpose === 'athlete_register' ? '/a/register/form' : '/a/checkin';
      const q = path === '/a/register/form' ? `#token=${encodeURIComponent(result.token)}&linked=${linked}` : `#token=${encodeURIComponent(result.token)}`;
      return reply.redirect(`${env.WEB_ORIGIN}${path}${q}`);
    }
    reply.setCookie(env.REFRESH_COOKIE_NAME, (result as any).refreshToken, cookieOpts((result as any).refreshExpiresAt));
    return reply.redirect(`${env.WEB_ORIGIN}/auth/callback?status=ok&returnTo=${encodeURIComponent((result as any).returnTo || '/')}`);
  });
};

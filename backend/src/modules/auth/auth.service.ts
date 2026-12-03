import { and, eq, gt, isNull } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { db } from '../../db/client.js';
import { oauthStates, refreshTokens, users, staffMembers, tenantMemberships } from '../../db/schema/index.js';
import { handleCheckinCallback, handleAbsenceCallback, handleAthleteRegisterCallback } from '../attendance/public.routes.js';
import { audit } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import { hashPassword, newId, randomToken, sha256Hex, verifyPassword } from '../../lib/crypto.js';
import { signAccessToken } from '../../lib/jwt.js';
import { buildGoogleAuthUrl, exchangeGoogleCode, isGoogleConfigured } from '../../lib/google-oauth.js';

type ReqMeta = { ip?: string | null; userAgent?: string | null };

function parseTtl(ttl: string): number {
  const m = /^(\d+)([smhd])$/.exec(ttl);
  if (!m) return 900;
  const n = Number(m[1]);
  const mult = m[2] === 's' ? 1 : m[2] === 'm' ? 60 : m[2] === 'h' ? 3600 : 86400;
  return n * mult;
}

export function accessExpirySeconds() { return parseTtl(env.JWT_ACCESS_TTL); }

export async function issueSession(user: typeof users.$inferSelect, meta: ReqMeta, familyId?: string) {
  const accessToken = await signAccessToken({
    sub: user.id, email: user.email, isPlatformAdmin: user.isPlatformAdmin, mustChangePassword: user.mustChangePassword,
  });
  const rawRefresh = randomToken(48);
  const fid = familyId ?? newId();
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86400_000);
  const [row] = await db.insert(refreshTokens).values({
    userId: user.id, familyId: fid, tokenHash: sha256Hex(rawRefresh), expiresAt, userAgent: meta.userAgent ?? null, ip: meta.ip ?? null,
  }).returning({ id: refreshTokens.id });
  return { accessToken, expiresIn: accessExpirySeconds(), refreshToken: rawRefresh, refreshExpiresAt: expiresAt, refreshTokenId: row.id };
}

export async function loginLocal(email: string, password: string, meta: ReqMeta) {
  const user = await db.query.users.findFirst({ where: eq(users.email, email.toLowerCase()) });
  if (!user || !user.passwordHash) throw new AppError('INVALID_CREDENTIALS', 401, 'Invalid email or password');
  if (!user.isActive) throw new AppError('USER_DISABLED', 403, 'User is disabled');
  const ok = await verifyPassword(user.passwordHash, password);
  if (!ok) throw new AppError('INVALID_CREDENTIALS', 401, 'Invalid email or password');
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
  const session = await issueSession(user, meta);
  return { ...session, user: sanitizeUser(user) };
}

export async function rotateRefresh(raw: string | undefined, meta: ReqMeta) {
  if (!raw) throw new AppError('REFRESH_INVALID', 401, 'Invalid refresh token');
  const hash = sha256Hex(raw);
  const token = await db.query.refreshTokens.findFirst({ where: eq(refreshTokens.tokenHash, hash) });
  if (!token) throw new AppError('REFRESH_INVALID', 401, 'Invalid refresh token');
  if (token.revokedAt) {
    await db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.familyId, token.familyId));
    throw new AppError('REFRESH_INVALID', 401, 'Refresh token reuse detected');
  }
  if (token.expiresAt.getTime() < Date.now()) throw new AppError('REFRESH_INVALID', 401, 'Refresh token expired');
  const user = await db.query.users.findFirst({ where: eq(users.id, token.userId) });
  if (!user || !user.isActive) throw new AppError('REFRESH_INVALID', 401, 'Invalid refresh token');
  await db.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.id, token.id));
  const session = await issueSession(user, meta, token.familyId);
  await db.update(refreshTokens).set({ replacedById: session.refreshTokenId }).where(eq(refreshTokens.id, token.id));
  return session;
}

export async function logout(raw: string | undefined) {
  if (!raw) return;
  const hash = sha256Hex(raw);
  await db.update(refreshTokens).set({ revokedAt: new Date() }).where(and(eq(refreshTokens.tokenHash, hash), isNull(refreshTokens.revokedAt)));
}

export async function changePassword(userId: string, currentPassword: string | undefined, newPassword: string, meta: ReqMeta) {
  if (newPassword.length < env.PASSWORD_MIN_LENGTH) throw new AppError('VALIDATION_ERROR', 400, `Password must be at least ${env.PASSWORD_MIN_LENGTH} characters`);
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!user) throw new AppError('NOT_FOUND', 404, 'User not found');
  if (user.passwordHash) {
    if (!currentPassword) throw new AppError('VALIDATION_ERROR', 400, 'Current password required');
    const ok = await verifyPassword(user.passwordHash, currentPassword);
    if (!ok) throw new AppError('INVALID_CREDENTIALS', 401, 'Invalid current password');
  }
  const passwordHash = await hashPassword(newPassword);
  await db.update(users).set({ passwordHash, mustChangePassword: false }).where(eq(users.id, userId));
  await audit({ tenantId: null, actorType: 'user', actorUserId: userId, action: 'auth.password.change', entityType: 'user', entityId: userId, ip: meta.ip ?? null });
}

export async function startGoogleOAuth(returnTo: string | undefined) {
  if (!isGoogleConfigured()) throw new AppError('FORBIDDEN', 403, 'Google OAuth not configured');
  const safeReturnTo = returnTo && returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/';
  const stateId = newId();
  const nonce = randomToken(24);
  const codeVerifier = randomToken(48);
  const expiresAt = new Date(Date.now() + env.OAUTH_STATE_TTL_MINUTES * 60_000);
  await db.insert(oauthStates).values({ id: stateId, purpose: 'staff_login', nonce, codeVerifier, payload: { returnTo: safeReturnTo }, expiresAt });
  return buildGoogleAuthUrl(stateId, codeVerifier, nonce);
}

export async function handleGoogleCallback(code: string, state: string, meta: ReqMeta) {
  const pre = await db.query.oauthStates.findFirst({ where: eq(oauthStates.id, state) });
  if (pre && !pre.consumedAt && pre.expiresAt.getTime() >= Date.now()) {
    if (pre.purpose === 'attendance_checkin') return handleCheckinCallback(code, state, meta);
    if (pre.purpose === 'absence_request') return handleAbsenceCallback(code, state, meta);
    if (pre.purpose === 'athlete_register') return handleAthleteRegisterCallback(code, state, meta);
  }
  const row = await db.query.oauthStates.findFirst({ where: eq(oauthStates.id, state) });
  if (!row || row.purpose !== 'staff_login' || row.consumedAt || row.expiresAt.getTime() < Date.now()) {
    return { ok: false as const, code: 'STATE_INVALID', returnTo: '/' };
  }
  await db.update(oauthStates).set({ consumedAt: new Date() }).where(eq(oauthStates.id, row.id));
  try {
    const profile = await exchangeGoogleCode(code, row.codeVerifier);
    if (profile.nonce !== row.nonce) return { ok: false as const, code: 'STATE_INVALID', returnTo: '/' };
    if (!profile.emailVerified) return { ok: false as const, code: 'EMAIL_NOT_VERIFIED', returnTo: '/' };
let user = await db.query.users.findFirst({ where: eq(users.email, profile.email) });
    if (!user) {
      const staffRows = await db.select().from(staffMembers).where(and(eq(staffMembers.email, profile.email), eq(staffMembers.status, 'active')));
      if (staffRows.length) {
        [user] = await db.insert(users).values({ email: profile.email, fullName: profile.name, googleSub: profile.sub, avatarUrl: profile.picture ?? null, isActive: true }).returning();
        for (const s of staffRows) {
          await db.update(staffMembers).set({ userId: user.id, updatedAt: new Date() }).where(eq(staffMembers.id, s.id));
          const mem = await db.query.tenantMemberships.findFirst({ where: and(eq(tenantMemberships.tenantId, s.tenantId), eq(tenantMemberships.userId, user.id)) });
          if (!mem) await db.insert(tenantMemberships).values({ tenantId: s.tenantId, userId: user.id, role: 'member', isActive: true });
        }
      }
    }
    if (!user) return { ok: false as const, code: 'USER_NOT_FOUND', returnTo: '/' };
    if (!user.isActive) return { ok: false as const, code: 'USER_DISABLED', returnTo: '/' };
    if (user.googleSub && user.googleSub !== profile.sub) return { ok: false as const, code: 'GOOGLE_ACCOUNT_MISMATCH', returnTo: '/' };
    if (!user.googleSub) {
      await db.update(users).set({ googleSub: profile.sub, avatarUrl: profile.picture ?? user.avatarUrl, lastLoginAt: new Date() }).where(eq(users.id, user.id));
      user = { ...user, googleSub: profile.sub, avatarUrl: profile.picture ?? user.avatarUrl };
    } else {
      await db.update(users).set({ lastLoginAt: new Date(), avatarUrl: profile.picture ?? user.avatarUrl }).where(eq(users.id, user.id));
    }
    const session = await issueSession(user, meta);
    const returnTo = typeof row.payload?.returnTo === 'string' ? row.payload.returnTo : '/';
    return { ok: true as const, returnTo, ...session, user: sanitizeUser(user) };
  } catch {
    return { ok: false as const, code: 'STATE_INVALID', returnTo: '/' };
  }
}

export function sanitizeUser(u: typeof users.$inferSelect) {
  return {
    id: u.id, email: u.email, fullName: u.fullName, isPlatformAdmin: u.isPlatformAdmin,
    mustChangePassword: u.mustChangePassword, isActive: u.isActive, avatarUrl: u.avatarUrl,
  };
}

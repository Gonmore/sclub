import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { and, eq, gte, lte, isNull, or, inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { oauthStates, athletes, attendanceSessions, attendanceSessionDivisions, attendanceRecords, absenceRequests, clubs, tenants, divisions, files } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';
import { presignGet } from '../../lib/s3.js';
import { env } from '../../config/env.js';
import { exchangeGoogleCode } from '../../lib/google-oauth.js';
import { signPublicToken, verifyPublicToken } from '../../lib/public-token.js';
import { computeStatus, eligibleAthleteIds, resolveGeofence } from './attendance.service.js';

type Meta = { ip?: string | null; userAgent?: string | null };

export async function handleCheckinCallback(code: string, state: string, _meta: Meta) {
  const row = await db.query.oauthStates.findFirst({ where: eq(oauthStates.id, state) });
  if (!row || row.purpose !== 'attendance_checkin' || row.consumedAt || row.expiresAt.getTime() < Date.now()) {
    return { ok: false as const, code: 'STATE_INVALID' };
  }
  await db.update(oauthStates).set({ consumedAt: new Date() }).where(eq(oauthStates.id, row.id));
  try {
    const profile = await exchangeGoogleCode(code, row.codeVerifier);
    if (!profile.emailVerified) return { ok: false as const, code: 'EMAIL_NOT_VERIFIED' };
    const tenantId = typeof row.payload?.tenantId === 'string' ? row.payload.tenantId : null;
    const clubId = typeof row.payload?.clubId === 'string' ? row.payload.clubId : null;
    const athlete = tenantId
      ? await db.query.athletes.findFirst({ where: and(eq(athletes.email, profile.email), eq(athletes.tenantId, tenantId)) })
      : await db.query.athletes.findFirst({ where: eq(athletes.email, profile.email) });
    if (!athlete) return { ok: false as const, code: 'ATHLETE_NOT_FOUND' };
    if (clubId) {
      const { rosterEntries } = await import('../../db/schema/index.js');
      const inClub = await db.query.rosterEntries.findFirst({ where: and(eq(rosterEntries.athleteId, athlete.id), eq(rosterEntries.clubId, clubId), isNull(rosterEntries.leftOn)) });
      if (!inClub) return { ok: false as const, code: 'ATHLETE_NOT_FOUND' };
    }
    await db.update(athletes).set({ googleSub: profile.sub, avatarUrl: profile.picture ?? athlete.avatarUrl, updatedAt: new Date() }).where(eq(athletes.id, athlete.id));
    const scanAt = typeof row.payload?.scanAt === 'string' ? row.payload.scanAt : new Date().toISOString();
    const token = await signPublicToken({ scope: 'attendance_locate', athleteId: athlete.id, tenantId: athlete.tenantId, clubId: clubId ?? undefined, scanAt });
    return { ok: true as const, token, purpose: 'attendance_checkin' as const };
  } catch {
    return { ok: false as const, code: 'STATE_INVALID' };
  }
}

export async function handleAbsenceCallback(code: string, state: string, _meta: Meta) {
  const row = await db.query.oauthStates.findFirst({ where: eq(oauthStates.id, state) });
  if (!row || row.purpose !== 'absence_request' || row.consumedAt || row.expiresAt.getTime() < Date.now()) {
    return { ok: false as const, code: 'STATE_INVALID' };
  }
  await db.update(oauthStates).set({ consumedAt: new Date() }).where(eq(oauthStates.id, row.id));
  try {
    const profile = await exchangeGoogleCode(code, row.codeVerifier);
    if (!profile.emailVerified) return { ok: false as const, code: 'EMAIL_NOT_VERIFIED' };
    const clubId = typeof row.payload?.clubId === 'string' ? row.payload.clubId : null;
    if (!clubId) return { ok: false as const, code: 'ATHLETE_NOT_FOUND' };
    const athlete = await db.query.athletes.findFirst({ where: and(eq(athletes.email, profile.email), eq(athletes.tenantId, (await db.query.clubs.findFirst({ where: eq(clubs.id, clubId) }))!.tenantId)) });
    if (!athlete) return { ok: false as const, code: 'ATHLETE_NOT_FOUND' };
    const token = await signPublicToken({ scope: 'absence_request', athleteId: athlete.id, clubId, tenantId: athlete.tenantId });
    return { ok: true as const, token, purpose: 'absence_request' as const };
  } catch {
    return { ok: false as const, code: 'STATE_INVALID' };
  }
}

export async function handleAthleteRegisterCallback(code: string, state: string, _meta: Meta) {
  const row = await db.query.oauthStates.findFirst({ where: eq(oauthStates.id, state) });
  if (!row || row.purpose !== 'athlete_register' || row.consumedAt || row.expiresAt.getTime() < Date.now()) return { ok: false as const, code: 'STATE_INVALID' };
  await db.update(oauthStates).set({ consumedAt: new Date() }).where(eq(oauthStates.id, row.id));
  try {
    const profile = await exchangeGoogleCode(code, row.codeVerifier);
    if (!profile.emailVerified) return { ok: false as const, code: 'EMAIL_NOT_VERIFIED' };
    const tenantId = row.payload?.tenantId as string; const clubId = row.payload?.clubId as string;
    const existing = await db.query.athletes.findFirst({ where: and(eq(athletes.email, profile.email), eq(athletes.tenantId, tenantId)) });
    if (existing) await db.update(athletes).set({ googleSub: profile.sub, avatarUrl: profile.picture ?? existing.avatarUrl, updatedAt: new Date() }).where(eq(athletes.id, existing.id));
    const token = await signPublicToken({ scope: 'athlete_register', athleteId: existing?.id, tenantId, clubId, name: profile.name, picture: profile.picture, googleSub: profile.sub });
    return { ok: true as const, token, athleteId: existing?.id ?? null, email: profile.email, name: profile.name, picture: profile.picture, purpose: 'athlete_register' as const };
  } catch { return { ok: false as const, code: 'STATE_INVALID' }; }
}

export const publicRoutes: FastifyPluginAsync = async (app) => {
  app.get('/athlete/register', async (req, reply) => {
    const { c } = z.object({ c: z.string() }).parse(req.query);
    const [tenantSlug, clubSlug] = c.split('.');
    const tenant = await db.query.tenants.findFirst({ where: eq(tenants.slug, tenantSlug ?? '') });
    const club = tenant ? await db.query.clubs.findFirst({ where: and(eq(clubs.slug, clubSlug ?? ''), eq(clubs.tenantId, tenant!.id)) }) : null;
    if (!club) throw new AppError('NOT_FOUND', 404, 'Club not found');
    const { newId, randomToken } = await import('../../lib/crypto.js');
    const stateId = newId(); const nonce = randomToken(24); const codeVerifier = randomToken(48);
    await db.insert(oauthStates).values({ id: stateId, purpose: 'athlete_register', nonce, codeVerifier, payload: { tenantId: tenant!.id, clubId: club.id }, expiresAt: new Date(Date.now() + env.OAUTH_STATE_TTL_MINUTES * 60_000) });
    const { buildGoogleAuthUrl } = await import('../../lib/google-oauth.js');
    return reply.redirect(buildGoogleAuthUrl(stateId, codeVerifier, nonce));
  });

  app.post('/athlete/register/complete', async (req, reply) => {
    const auth = req.headers.authorization;
    if (!auth?.startsWith('Bearer ')) throw new AppError('UNAUTHENTICATED', 401, 'Token required');
    let payload;
    try { payload = await verifyPublicToken(auth.slice(7)); } catch { throw new AppError('PUBLIC_TOKEN_INVALID', 401, 'Invalid token'); }
    if (payload.scope !== 'athlete_register' && payload.scope !== 'absence_request') throw new AppError('PUBLIC_TOKEN_INVALID', 401, 'Invalid token');
    if (!payload.tenantId || !payload.clubId) throw new AppError('PUBLIC_TOKEN_INVALID', 401, 'Invalid token');
    const body = z.object({ firstName: z.string().min(1), lastName: z.string().min(1), documentType: z.string().min(1), documentNumber: z.string().min(1), birthDate: z.string(), sex: z.enum(['male', 'female']), phone: z.string().optional() }).parse(req.body);
    if (payload.athleteId) {
      const [u] = await db.update(athletes).set({ ...body, googleSub: payload.googleSub ?? undefined, avatarUrl: payload.picture ?? undefined, updatedAt: new Date() }).where(and(eq(athletes.id, payload.athleteId), eq(athletes.tenantId, payload.tenantId))).returning();
      return reply.send({ ok: true, athleteId: u.id });
    }
    const [a] = await db.insert(athletes).values({ tenantId: payload.tenantId, ...body, googleSub: payload.googleSub ?? null, avatarUrl: payload.picture ?? null, status: 'active' }).returning();
    return reply.status(201).send({ ok: true, athleteId: a.id });
  });

  app.get('/attendance/checkin', async (req, reply) => {
    const { c } = z.object({ c: z.string().min(1).optional() }).parse(req.query);
    let tenantId: string | undefined;
    let clubId: string | undefined;
    if (c) {
      const [tenantSlug, clubSlug] = c.split('.');
      const tenant = await db.query.tenants.findFirst({ where: eq(tenants.slug, tenantSlug ?? '') });
      const club = tenant ? await db.query.clubs.findFirst({ where: and(eq(clubs.slug, clubSlug ?? ''), eq(clubs.tenantId, tenant.id)) }) : null;
      if (!club || !tenant) throw new AppError('NOT_FOUND', 404, 'Club not found');
      tenantId = tenant.id; clubId = club.id;
    }
    const { newId } = await import('../../lib/crypto.js');
    const { randomToken } = await import('../../lib/crypto.js');
    const stateId = newId();
    const nonce = randomToken(24);
    const codeVerifier = randomToken(48);
    const expiresAt = new Date(Date.now() + env.OAUTH_STATE_TTL_MINUTES * 60_000);
    await db.insert(oauthStates).values({ id: stateId, purpose: 'attendance_checkin', nonce, codeVerifier, payload: { tenantId, clubId, scanAt: new Date().toISOString() }, expiresAt });
    const { buildGoogleAuthUrl } = await import('../../lib/google-oauth.js');
    return reply.redirect(buildGoogleAuthUrl(stateId, codeVerifier, nonce));
  });

  app.post('/attendance/locate', async (req, reply) => {
    const auth = req.headers.authorization;
    if (!auth?.startsWith('Bearer ')) throw new AppError('UNAUTHENTICATED', 401, 'Public token required');
    let payload;
    try { payload = await verifyPublicToken(auth.slice(7)); } catch { throw new AppError('PUBLIC_TOKEN_INVALID', 401, 'Invalid public token'); }
    if (payload.scope !== 'attendance_locate' || !payload.athleteId || !payload.tenantId) throw new AppError('PUBLIC_TOKEN_INVALID', 401, 'Invalid token');
    const body = z.object({ lat: z.number(), lng: z.number(), accuracy: z.number().min(0) }).parse(req.body);
    const scanAt = payload.scanAt ? new Date(payload.scanAt) : new Date();
    const { matches, error } = await resolveGeofence({ tenantId: payload.tenantId, athleteId: payload.athleteId, clubId: payload.clubId, lat: body.lat, lng: body.lng, accuracy: body.accuracy, now: scanAt });
    if (error && error !== 'NO_OPEN_SESSION' && error !== 'OUT_OF_GEOFENCE') throw new AppError(error, 422, error);
    const noOpenSession = !matches.length;

    const [club] = payload.clubId ? await db.select().from(clubs).where(eq(clubs.id, payload.clubId)) : [];
    let clubLogoUrl: string | null = null;
    if (club?.logoFileId) {
      const f = await db.query.files.findFirst({ where: eq(files.id, club.logoFileId) });
      if (f) clubLogoUrl = await presignGet(f.bucket, f.objectKey);
    }

    const results: any[] = [];
    for (const m of matches) {
      const s = m.session;
      const status = computeStatus(scanAt, s);
      if (status === 'closed') { results.push({ sessionId: s.id, status: 'closed', sessionTitle: s.title, divisionNames: [] }); continue; }
      const [existing] = await db.select().from(attendanceRecords).where(and(eq(attendanceRecords.sessionId, s.id), eq(attendanceRecords.athleteId, payload.athleteId)));
      const divRows = await db.select({ divisionId: attendanceSessionDivisions.divisionId }).from(attendanceSessionDivisions).where(eq(attendanceSessionDivisions.sessionId, s.id));
      const divIds = divRows.map((r) => r.divisionId);
      const divNames = divIds.length ? (await db.select({ name: divisions.name }).from(divisions).where(inArray(divisions.id, divIds))).map((r) => r.name) : [];
      if (existing) {
        results.push({ sessionId: s.id, status: existing.status, already: true, distance: m.distance, checkedInAt: existing.checkedInAt, lat: existing.locationLat, lng: existing.locationLng, sessionTitle: s.title, divisionNames: divNames });
        continue;
      }
      const [rec] = await db.insert(attendanceRecords).values({
        tenantId: payload.tenantId, clubId: s.clubId, sessionId: s.id, athleteId: payload.athleteId,
        status, source: 'qr', checkedInAt: scanAt, locationLat: String(body.lat), locationLng: String(body.lng), locationAccuracy: Math.round(body.accuracy),
      }).returning();
      results.push({ sessionId: s.id, status: rec.status, already: false, distance: m.distance, checkedInAt: rec.checkedInAt, lat: body.lat, lng: body.lng, needsLocationResolution: !!m.needsLocationResolution, primary: !!m.primary, sessionTitle: s.title, divisionNames: divNames });
    }
    const resultToken = await signPublicToken({ scope: 'attendance_locate', athleteId: payload.athleteId, tenantId: payload.tenantId, clubId: payload.clubId, scanAt: scanAt.toISOString() });
    return reply.status(201).send({ ok: true, scannedAt: scanAt.toISOString(), athleteId: payload.athleteId, location: { lat: body.lat, lng: body.lng }, noOpenSession, club: club ? { id: club.id, name: club.name, logoUrl: clubLogoUrl } : null, results, resultToken });
  });

  app.get('/attendance/result', async (req) => {
    const { r } = z.object({ r: z.string() }).parse(req.query);
    let payload;
    try { payload = await verifyPublicToken(r); } catch { throw new AppError('PUBLIC_TOKEN_INVALID', 401, 'Invalid token'); }
    if (!payload.athleteId) throw new AppError('PUBLIC_TOKEN_INVALID', 401, 'Invalid token');
    const athlete = await db.query.athletes.findFirst({ where: eq(athletes.id, payload.athleteId) });
    const recs = await db.select().from(attendanceRecords).where(eq(attendanceRecords.athleteId, payload.athleteId));
    return { athleteName: athlete ? `${athlete.firstName} ${athlete.lastName}` : '', results: recs.map((r) => ({ sessionId: r.sessionId, status: r.status, checkedInAt: r.checkedInAt })) };
  });

  app.get('/absence/start', async (req, reply) => {
    const { c } = z.object({ c: z.string() }).parse(req.query);
    const [tenantSlug, clubSlug] = c.split('.');
    const [club] = await db.select().from(clubs).where(and(eq(clubs.slug, clubSlug ?? ''), eq(clubs.tenantId, (await db.query.tenants.findFirst({ where: eq(tenants.slug, tenantSlug ?? '') }))?.id ?? '')));
    if (!club) throw new AppError('NOT_FOUND', 404, 'Club not found');
    const { newId, randomToken } = await import('../../lib/crypto.js');
    const stateId = newId(); const nonce = randomToken(24); const codeVerifier = randomToken(48);
    await db.insert(oauthStates).values({ id: stateId, purpose: 'absence_request', nonce, codeVerifier, payload: { clubId: club.id }, expiresAt: new Date(Date.now() + env.OAUTH_STATE_TTL_MINUTES * 60_000) });
    const { buildGoogleAuthUrl } = await import('../../lib/google-oauth.js');
    return reply.redirect(buildGoogleAuthUrl(stateId, codeVerifier, nonce));
  });

  app.get('/absence/context', async (req) => {
    const auth = req.headers.authorization;
    if (!auth?.startsWith('Bearer ')) throw new AppError('UNAUTHENTICATED', 401, 'Public token required');
    let payload;
    try { payload = await verifyPublicToken(auth.slice(7)); } catch { throw new AppError('PUBLIC_TOKEN_INVALID', 401, 'Invalid token'); }
    if (payload.scope !== 'absence_request' || !payload.athleteId || !payload.clubId) throw new AppError('PUBLIC_TOKEN_INVALID', 401, 'Invalid token');
    const today = new Date();
    const from = new Date(today.getTime() - env.ABSENCE_REQUEST_MAX_DAYS_BACK * 86400_000).toISOString().slice(0, 10);
    const to = new Date(today.getTime() + env.ABSENCE_REQUEST_MAX_DAYS_AHEAD * 86400_000).toISOString().slice(0, 10);
    const sessions = await db.select().from(attendanceSessions).where(and(eq(attendanceSessions.clubId, payload.clubId), gte(attendanceSessions.scheduledStart, new Date(from)), lte(attendanceSessions.scheduledStart, new Date(to))));
    const my = await db.select().from(absenceRequests).where(eq(absenceRequests.athleteId, payload.athleteId));
    const athlete = await db.query.athletes.findFirst({ where: eq(athletes.id, payload.athleteId) });
    return { athlete, sessions, myRequests: my };
  });

  app.post('/absence/requests', async (req, reply) => {
    const auth = req.headers.authorization;
    if (!auth?.startsWith('Bearer ')) throw new AppError('UNAUTHENTICATED', 401, 'Public token required');
    let payload;
    try { payload = await verifyPublicToken(auth.slice(7)); } catch { throw new AppError('PUBLIC_TOKEN_INVALID', 401, 'Invalid token'); }
    if (payload.scope !== 'absence_request' || !payload.athleteId || !payload.clubId) throw new AppError('PUBLIC_TOKEN_INVALID', 401, 'Invalid token');
    const body = z.object({ sessionId: z.string().uuid().optional(), requestedDate: z.string(), reason: z.string().min(5).max(1000), attachmentFileId: z.string().uuid().optional() }).parse(req.body);
    const dup = await db.query.absenceRequests.findFirst({ where: and(eq(absenceRequests.athleteId, payload.athleteId), eq(absenceRequests.requestedDate, body.requestedDate), eq(absenceRequests.status, 'pending')) });
    if (dup) throw new AppError('REQUEST_ALREADY_EXISTS', 409, 'Request already exists');
    const [r] = await db.insert(absenceRequests).values({ tenantId: payload.tenantId!, clubId: payload.clubId, athleteId: payload.athleteId, sessionId: body.sessionId ?? null, requestedDate: body.requestedDate, reason: body.reason, attachmentFileId: body.attachmentFileId ?? null }).returning();
    return reply.status(201).send(r);
  });
};
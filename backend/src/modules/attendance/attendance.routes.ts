import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { attendanceSchedules, attendanceSessions, attendanceSessionDivisions, attendanceRecords, attendanceRecordChanges, absenceRequests, divisions, venues, attendanceLocations } from '../../db/schema/index.js';
import { authenticate } from '../../plugins/auth.js';
import { requireDivisionPermissions } from '../../plugins/tenant-context.js';
import { clubContext, requireModule, requirePermission } from '../../plugins/tenant-context.js';
import { AppError } from '../../lib/errors.js';
import { audit } from '../../lib/audit.js';
import { computeStatus, eligibleAthleteIds } from './attendance.service.js';
import { env } from '../../config/env.js';

const scheduleSchema = z.object({
  title: z.string().min(1).max(120), eventType: z.enum(['training', 'match', 'gym', 'other']),
  venueId: z.string().uuid().optional(), divisionIds: z.array(z.string().uuid()).min(1),
  weekdays: z.array(z.number().int().min(1).max(7)).min(1), startTime: z.string(), endTime: z.string(),
  validFrom: z.string(), validTo: z.string().optional(), toleranceMinutes: z.number().int().min(0).default(10),
  opensMinutesBefore: z.number().int().min(0).default(30),
  locationId: z.string().uuid().optional(),
  locationName: z.string().max(120).optional(),
  locationLat: z.number().min(-90).max(90).optional(), locationLng: z.number().min(-180).max(180).optional(),
  geofenceRadiusMeters: z.number().int().min(50).max(1000).optional(),
});

function combine(dateStr: string, timeStr: string): Date {
  return new Date(`${dateStr}T${timeStr.length === 5 ? timeStr + ':00' : timeStr}`);
}

export const attendanceRoutes: FastifyPluginAsync = async (app) => {
  function assertDivisionPerm(ctx: any, perm: any, divisionId: string) {
    if (ctx.isTenantAdmin || ctx.isClubAdmin) return;
    if (ctx.perms.get('*')?.has(perm)) return;
    if (ctx.perms.get(divisionId)?.has(perm)) return;
    throw new AppError('FORBIDDEN', 403, `Missing permission: ${perm} in division`);
  }
  async function assertSessionDivisionPerms(ctx: any, perm: any, sessionId: string, extraIds: string[] = []) {
    const rows = await db.select({ divisionId: attendanceSessionDivisions.divisionId }).from(attendanceSessionDivisions).where(eq(attendanceSessionDivisions.sessionId, sessionId));
    const ids = [...new Set([...rows.map((r: any) => r.divisionId), ...extraIds])];
    if (!ids.length) throw new AppError('DIVISION_REQUIRED', 422, 'Session has no divisions');
    for (const id of ids) assertDivisionPerm(ctx, perm, id);
  }

  // Schedules
  app.get('/:clubId/attendance/locations', { preHandler: [authenticate, clubContext, requireModule('attendance')] }, async (req) => {
    return db.select().from(attendanceLocations).where(and(eq(attendanceLocations.clubId, req.ctx!.clubId), eq(attendanceLocations.isActive, true)));
  });
  app.post('/:clubId/attendance/locations', { preHandler: [authenticate, clubContext, requireModule('attendance'), requirePermission('attendance.manage')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const body = z.object({ name: z.string().min(1).max(120), locationLat: z.number().min(-90).max(90), locationLng: z.number().min(-180).max(180), geofenceRadiusMeters: z.number().int().min(50).max(1000).default(1000) }).parse(req.body);
    const [row] = await db.insert(attendanceLocations).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, name: body.name.trim(), locationLat: String(body.locationLat), locationLng: String(body.locationLng), geofenceRadiusMeters: body.geofenceRadiusMeters }).returning();
    return reply.status(201).send(row);
  });

  app.get('/:clubId/attendance/schedules', { preHandler: [authenticate, clubContext, requireModule('attendance')] }, async (req) => {
    return db.select().from(attendanceSchedules).where(eq(attendanceSchedules.clubId, req.ctx!.clubId));
  });
  app.post('/:clubId/attendance/schedules', { preHandler: [authenticate, clubContext, requireModule('attendance'), requirePermission('attendance.manage')] }, async (req, reply) => {
    const ctx = req.ctx!; const body = scheduleSchema.parse(req.body);
    const { divisionIds, ...rest } = scheduleSchema.parse(req.body);
    for (const d of divisionIds) {
      const [div] = await db.select().from(divisions).where(and(eq(divisions.id, d), eq(divisions.clubId, ctx.clubId)));
      if (!div) throw new AppError('DIVISION_NOT_IN_CLUB', 422, 'Division not in club');
    }
    const [s] = await db.insert(attendanceSchedules).values({
      tenantId: ctx.tenantId, clubId: ctx.clubId, ...rest,
      venueId: rest.venueId ?? null, validTo: rest.validTo ?? null,
      locationId: rest.locationId ?? null,
      locationName: rest.locationName ?? null,
      locationLat: rest.locationLat != null ? String(rest.locationLat) : null,
      locationLng: rest.locationLng != null ? String(rest.locationLng) : null,
      geofenceRadiusMeters: rest.geofenceRadiusMeters ?? null,
    }).returning();
    await db.insert(attendanceSessionDivisions).values(divisionIds.map((divisionId) => ({ sessionId: s.id, divisionId }))).onConflictDoNothing();
    return reply.status(201).send(s);
  });
  app.patch('/:clubId/attendance/schedules/:id', { preHandler: [authenticate, clubContext, requireModule('attendance'), requirePermission('attendance.manage')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = scheduleSchema.partial().extend({ isActive: z.boolean().optional() }).parse(req.body);
    const patch: any = { ...body, updatedAt: new Date() };
    if (body.locationLat !== undefined) patch.locationLat = body.locationLat == null ? null : String(body.locationLat);
    if (body.locationLng !== undefined) patch.locationLng = body.locationLng == null ? null : String(body.locationLng);
    if (body.locationName !== undefined) patch.locationName = body.locationName || null;
    if (body.locationId !== undefined) patch.locationId = body.locationId || null;
    const [u] = await db.update(attendanceSchedules).set(patch).where(and(eq(attendanceSchedules.id, id), eq(attendanceSchedules.clubId, ctx.clubId))).returning();
    if (!u) throw new AppError('NOT_FOUND', 404, 'Schedule not found');
    return u;
  });
  app.post('/:clubId/attendance/schedules/:id/deactivate', { preHandler: [authenticate, clubContext, requireModule('attendance'), requirePermission('attendance.manage')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    await db.update(attendanceSchedules).set({ isActive: false, updatedAt: new Date() }).where(and(eq(attendanceSchedules.id, id), eq(attendanceSchedules.clubId, ctx.clubId)));
    await db.update(attendanceSessions).set({ status: 'cancelled', updatedAt: new Date() }).where(and(eq(attendanceSessions.scheduleId, id), eq(attendanceSessions.status, 'scheduled')));
    return { ok: true };
  });

  // Sessions
  app.get('/:clubId/attendance/sessions', { preHandler: [authenticate, clubContext, requireModule('attendance')] }, async (req) => {
    const rows = await db.select().from(attendanceSessions).where(eq(attendanceSessions.clubId, req.ctx!.clubId));
    const ids = rows.map((r) => r.id);
    const divRows = ids.length ? await db.select().from(attendanceSessionDivisions).where(inArray(attendanceSessionDivisions.sessionId, ids)) : [];
    const by = new Map<string, string[]>();
    for (const r of divRows) { const arr = by.get(r.sessionId) ?? []; arr.push(r.divisionId); by.set(r.sessionId, arr); }
    return rows.map((r) => ({ ...r, divisionIds: by.get(r.id) ?? [] }));
  });
  app.post('/:clubId/attendance/sessions', { preHandler: [authenticate, clubContext, requireModule('attendance'), requireDivisionPermissions('attendance.manage', (req) => (req.body as any)?.divisionIds ?? [])] }, async (req, reply) => {
    const ctx = req.ctx!;
    const body = z.object({
      title: z.string().min(1).max(120), eventType: z.enum(['training', 'match', 'gym', 'other']),
      divisionIds: z.array(z.string().uuid()).min(1), venueId: z.string().uuid().optional(),
      scheduledStart: z.string(), scheduledEnd: z.string(), toleranceMinutes: z.number().int().min(0).default(10),
      opensMinutesBefore: z.number().int().min(0).default(30), matchId: z.string().uuid().optional(),
      geofenceRadiusMeters: z.number().int().min(50).max(1000).optional(), locationRequired: z.boolean().optional(),
      locationId: z.string().uuid().optional(), locationName: z.string().max(120).optional(),
      locationLat: z.number().min(-90).max(90).optional(), locationLng: z.number().min(-180).max(180).optional(),
    }).parse(req.body);
    const start = new Date(body.scheduledStart); const end = new Date(body.scheduledEnd);
    if (end <= start) throw new AppError('VALIDATION_ERROR', 400, 'Invalid range');
    if (end.getTime() - start.getTime() > 12 * 3600_000) throw new AppError('SESSION_TOO_LONG', 422, 'Session too long');
    for (const d of body.divisionIds) {
      const [div] = await db.select().from(divisions).where(and(eq(divisions.id, d), eq(divisions.clubId, ctx.clubId)));
      if (!div) throw new AppError('DIVISION_NOT_IN_CLUB', 422, 'Division not in club');
    }
    const overlap = await db.select().from(attendanceSessions).where(and(
      eq(attendanceSessions.clubId, ctx.clubId), eq(attendanceSessions.status, 'scheduled'),
      sql`${attendanceSessions.scheduledStart} < ${end} and ${attendanceSessions.scheduledEnd} > ${start}`,
    ));
    if (overlap.length) throw new AppError('SESSION_OVERLAP', 409, 'Session overlap', { sessionIds: overlap.map((o) => o.id) });
    const [s] = await db.insert(attendanceSessions).values({
      tenantId: ctx.tenantId, clubId: ctx.clubId, title: body.title, eventType: body.eventType,
      venueId: body.venueId ?? null, matchId: body.matchId ?? null, scheduledStart: start, scheduledEnd: end,
      toleranceMinutes: body.toleranceMinutes, checkinOpensAt: new Date(start.getTime() - body.opensMinutesBefore * 60_000),
      checkinClosesAt: end,
      geofenceRadiusMeters: body.geofenceRadiusMeters ?? 1000,
      locationId: body.locationId ?? null,
      locationName: body.locationName ?? null,
      locationLat: body.locationLat != null ? String(body.locationLat) : null,
      locationLng: body.locationLng != null ? String(body.locationLng) : null,
      locationRequired: body.locationRequired ?? env.ATTENDANCE_LOCATION_REQUIRED,
    }).returning();
    await db.insert(attendanceSessionDivisions).values(body.divisionIds.map((divisionId) => ({ sessionId: s.id, divisionId }))).onConflictDoNothing();
    return reply.status(201).send(s);
  });
  app.post('/:clubId/attendance/sessions/:id/open', { preHandler: [authenticate, clubContext, requireModule('attendance'), requirePermission('attendance.manage')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const [s] = await db.select().from(attendanceSessions).where(and(eq(attendanceSessions.id, id), eq(attendanceSessions.clubId, ctx.clubId)));
    if (!s) throw new AppError('NOT_FOUND', 404, 'Session not found');
    await assertSessionDivisionPerms(ctx, 'attendance.manage', s.id);
    if (s.status !== 'scheduled') throw new AppError('SESSION_NOT_OPENABLE', 409, 'Session not openable');
    const [u] = await db.update(attendanceSessions).set({ status: 'open', openedAt: new Date(), openedBy: req.authUser!.id, updatedAt: new Date() }).where(eq(attendanceSessions.id, id)).returning();
    return u;
  });
  app.post('/:clubId/attendance/sessions/:id/close', { preHandler: [authenticate, clubContext, requireModule('attendance'), requirePermission('attendance.manage')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const [s] = await db.select().from(attendanceSessions).where(and(eq(attendanceSessions.id, id), eq(attendanceSessions.clubId, ctx.clubId)));
    if (!s) throw new AppError('NOT_FOUND', 404, 'Session not found');
    await assertSessionDivisionPerms(ctx, 'attendance.manage', s.id);
    if (s.status !== 'open') throw new AppError('SESSION_NOT_OPEN', 409, 'Session not open');
    const eligible = await eligibleAthleteIds(id, new Date());
    const existing = await db.select().from(attendanceRecords).where(eq(attendanceRecords.sessionId, id));
    const have = new Set(existing.map((e) => e.athleteId));
    const missing = eligible.filter((a) => !have.has(a));
    let absent = 0; let justified = 0;
    for (const athleteId of missing) {
      const reqRow = await db.query.absenceRequests.findFirst({ where: and(eq(absenceRequests.athleteId, athleteId), eq(absenceRequests.requestedDate, s.scheduledStart.toISOString().slice(0, 10)), eq(absenceRequests.status, 'approved')) });
      const status = reqRow ? 'justified' : 'absent';
      await db.insert(attendanceRecords).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, sessionId: id, athleteId, status, source: reqRow ? 'justification' : 'system_close', createdBy: req.authUser!.id });
      if (status === 'absent') absent++; else justified++;
    }
    // auto-resolve session location by majority when coach didn't define it
    let resolvedLocation: any = null;
    if (s.locationLat == null || s.locationLng == null) {
      const pts = existing.filter((r) => r.locationLat != null && r.locationLng != null).map((r) => ({ lat: Number(r.locationLat), lng: Number(r.locationLng) }));
      if (pts.length) {
        // simple majority: pick point with most neighbors within 200m, use its centroid neighborhood
        let best: { lat: number; lng: number; count: number } | null = null;
        for (const p of pts) {
          const neighbors = pts.filter((q) => {
            const dLat = (p.lat - q.lat) * 111320;
            const dLng = (p.lng - q.lng) * 111320 * Math.cos((p.lat * Math.PI) / 180);
            return Math.sqrt(dLat*dLat + dLng*dLng) <= 250;
          });
          if (!best || neighbors.length > best.count) {
            const lat = neighbors.reduce((a,n)=>a+n.lat,0)/neighbors.length;
            const lng = neighbors.reduce((a,n)=>a+n.lng,0)/neighbors.length;
            best = { lat, lng, count: neighbors.length };
          }
        }
        if (best && best.count >= Math.ceil(pts.length / 2)) {
          resolvedLocation = { locationLat: String(best.lat.toFixed(6)), locationLng: String(best.lng.toFixed(6)) };
        }
      }
    }
    await db.update(attendanceSessions).set({ status: 'closed', closedAt: new Date(), closedBy: req.authUser!.id, ...(resolvedLocation ?? {}), updatedAt: new Date() }).where(eq(attendanceSessions.id, id));
    return { absent, justified, resolvedLocation };
  });
  app.patch('/:clubId/attendance/sessions/:id', { preHandler: [authenticate, clubContext, requireModule('attendance'), requirePermission('attendance.manage')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({
      title: z.string().min(1).max(120).optional(),
      eventType: z.enum(['training', 'match', 'gym', 'other']).optional(),
      venueId: z.string().uuid().nullable().optional(),
      scheduledStart: z.string().optional(),
      scheduledEnd: z.string().optional(),
      toleranceMinutes: z.number().int().min(0).optional(),
      opensMinutesBefore: z.number().int().min(0).optional(),
      geofenceRadiusMeters: z.number().int().min(50).max(1000).nullable().optional(),
      locationId: z.string().uuid().nullable().optional(),
      locationName: z.string().max(120).nullable().optional(),
      locationLat: z.number().min(-90).max(90).nullable().optional(),
      locationLng: z.number().min(-180).max(180).nullable().optional(),
      locationRequired: z.boolean().optional(),
      divisionIds: z.array(z.string().uuid()).min(1).optional(),
    }).parse(req.body);
    const [s] = await db.select().from(attendanceSessions).where(and(eq(attendanceSessions.id, id), eq(attendanceSessions.clubId, ctx.clubId)));
    if (!s) throw new AppError('NOT_FOUND', 404, 'Session not found');
    await assertSessionDivisionPerms(ctx, 'attendance.manage', s.id, body.divisionIds ?? []);
    if (s.status === 'cancelled') throw new AppError('SESSION_NOT_EDITABLE', 409, 'Session not editable');
    const keys = Object.keys(body).filter((k) => (body as any)[k] !== undefined);
    const locationOnly = keys.length > 0 && keys.every((k) => ['locationLat', 'locationLng', 'geofenceRadiusMeters', 'locationRequired', 'venueId', 'locationId', 'locationName'].includes(k));
    if (s.status === 'closed' && !locationOnly) throw new AppError('SESSION_NOT_EDITABLE', 409, 'Session closed: only location can be updated');
    const patch: any = { ...body, updatedAt: new Date() };
    if (body.scheduledStart) patch.scheduledStart = new Date(body.scheduledStart);
    if (body.scheduledEnd) patch.scheduledEnd = new Date(body.scheduledEnd);
    const start = patch.scheduledStart ?? s.scheduledStart;
    const end = patch.scheduledEnd ?? s.scheduledEnd;
    if (end <= start) throw new AppError('VALIDATION_ERROR', 400, 'Invalid range');
    if (body.opensMinutesBefore !== undefined) patch.checkinOpensAt = new Date(start.getTime() - body.opensMinutesBefore * 60_000);
    if (body.scheduledStart !== undefined && body.opensMinutesBefore === undefined) patch.checkinOpensAt = new Date(start.getTime() - (s.toleranceMinutes ? (s.checkinOpensAt ? Math.round((start.getTime() - s.checkinOpensAt.getTime()) / 60000) : 30) : 30) * 60_000);
    if (body.scheduledEnd !== undefined) patch.checkinClosesAt = end;
    if (body.locationLat !== undefined) patch.locationLat = body.locationLat == null ? null : String(body.locationLat);
    if (body.locationLng !== undefined) patch.locationLng = body.locationLng == null ? null : String(body.locationLng);
    if (body.divisionIds) {
      for (const d of body.divisionIds) {
        const [div] = await db.select().from(divisions).where(and(eq(divisions.id, d), eq(divisions.clubId, ctx.clubId)));
        if (!div) throw new AppError('DIVISION_NOT_IN_CLUB', 422, 'Division not in club');
      }
    }
    const [u] = await db.update(attendanceSessions).set(patch).where(eq(attendanceSessions.id, id)).returning();
    if (body.divisionIds) {
      await db.delete(attendanceSessionDivisions).where(eq(attendanceSessionDivisions.sessionId, id));
      await db.insert(attendanceSessionDivisions).values(body.divisionIds.map((divisionId) => ({ sessionId: id, divisionId }))).onConflictDoNothing();
    }
    return { ...u, divisionIds: body.divisionIds ?? (await db.select().from(attendanceSessionDivisions).where(eq(attendanceSessionDivisions.sessionId, id))).map((r) => r.divisionId) };
  });

  app.post('/:clubId/attendance/sessions/:id/cancel', { preHandler: [authenticate, clubContext, requireModule('attendance'), requirePermission('attendance.manage')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ reason: z.string().min(1) }).parse(req.body);
    const [s] = await db.select().from(attendanceSessions).where(and(eq(attendanceSessions.id, id), eq(attendanceSessions.clubId, ctx.clubId)));
    if (!s) throw new AppError('NOT_FOUND', 404, 'Session not found');
    await assertSessionDivisionPerms(ctx, 'attendance.manage', s.id);
    const recs = await db.select({ id: attendanceRecords.id }).from(attendanceRecords).where(eq(attendanceRecords.sessionId, id)).limit(1);
    if (recs.length) throw new AppError('SESSION_HAS_RECORDS', 409, 'Session has records');
    const [u] = await db.update(attendanceSessions).set({ status: 'cancelled', cancelReason: body.reason, updatedAt: new Date() }).where(and(eq(attendanceSessions.id, id), eq(attendanceSessions.clubId, ctx.clubId))).returning();
    if (!u) throw new AppError('NOT_FOUND', 404, 'Session not found');
    return u;
  });
  app.get('/:clubId/attendance/sessions/:id/live', { preHandler: [authenticate, clubContext, requireModule('attendance')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const [s] = await db.select().from(attendanceSessions).where(and(eq(attendanceSessions.id, id), eq(attendanceSessions.clubId, ctx.clubId)));
    if (!s) throw new AppError('NOT_FOUND', 404, 'Session not found');
    const recs = await db.select().from(attendanceRecords).where(eq(attendanceRecords.sessionId, id));
    const counts = { expected: 0, present: 0, late: 0, absent: 0, justified: 0, pending: 0 };
    const eligible = await eligibleAthleteIds(id, new Date());
    counts.expected = eligible.length;
    for (const r of recs) counts[r.status as 'present']++;
    counts.pending = Math.max(0, counts.expected - recs.length);
    const { clubs, tenants } = await import('../../db/schema/index.js');
    const [club] = await db.select().from(clubs).where(eq(clubs.id, ctx.clubId));
    const [tenant] = club ? await db.select().from(tenants).where(eq(tenants.id, club.tenantId)) : [null];
    const qrUrl = club && tenant ? `${env.API_PUBLIC_URL}/api/v1/public/attendance/checkin?c=${encodeURIComponent(`${tenant.slug}.${club.slug}`)}` : `${env.API_PUBLIC_URL}/api/v1/public/attendance/checkin`;
    return { session: s, counts, recent: recs.slice(-10).reverse(), qr: { url: qrUrl } };
  });
  app.get('/:clubId/attendance/sessions/:id/records', { preHandler: [authenticate, clubContext, requireModule('attendance')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const eligible = await eligibleAthleteIds(id, new Date());
    const recs = await db.select().from(attendanceRecords).where(eq(attendanceRecords.sessionId, id));
    const map = new Map(recs.map((r) => [r.athleteId, r]));
    const { athletes } = await import('../../db/schema/index.js');
    const rows = eligible.length ? await db.select({ id: athletes.id, firstName: athletes.firstName, lastName: athletes.lastName }).from(athletes).where(inArray(athletes.id, eligible)) : [];
    const nameById = new Map(rows.map((r) => [r.id, `${r.firstName} ${r.lastName}`.trim()]));
    return eligible.map((a) => {
      const rec: any = map.get(a);
      return {
        athleteId: a,
        athleteName: nameById.get(a) ?? a.slice(0, 8),
        status: rec?.status ?? 'pending',
        checkedInAt: rec?.checkedInAt ?? null,
        source: rec?.source ?? null,
        reason: rec?.reason ?? null,
      };
    });
  });
  app.put('/:clubId/attendance/sessions/:id/records/:athleteId', { preHandler: [authenticate, clubContext, requireModule('attendance'), requirePermission('attendance.manage')] }, async (req) => {
    const ctx = req.ctx!; const { id, athleteId } = z.object({ id: z.string().uuid(), athleteId: z.string().uuid() }).parse(req.params);
    const body = z.object({ status: z.enum(['present', 'late', 'absent', 'justified']), reason: z.string().optional() }).parse(req.body);
    const [s] = await db.select().from(attendanceSessions).where(eq(attendanceSessions.id, id));
    await assertSessionDivisionPerms(ctx, 'attendance.manage', s.id);
    const eligible = await eligibleAthleteIds(id, new Date());
    if (!eligible.includes(athleteId)) throw new AppError('ATHLETE_NOT_ELIGIBLE', 422, 'Athlete not eligible');
    if (s.status === 'closed' && !body.reason) throw new AppError('REASON_REQUIRED', 422, 'Reason required');
    const [existing] = await db.select().from(attendanceRecords).where(and(eq(attendanceRecords.sessionId, id), eq(attendanceRecords.athleteId, athleteId)));
    let rec;
    if (existing) {
      [rec] = await db.update(attendanceRecords).set({ status: body.status, reason: body.reason ?? existing.reason, source: 'manual', createdBy: req.authUser!.id, updatedAt: new Date() }).where(eq(attendanceRecords.id, existing.id)).returning();
      await db.insert(attendanceRecordChanges).values({ recordId: existing.id, changedBy: req.authUser!.id, before: existing, after: rec, reason: body.reason ?? null });
    } else {
      [rec] = await db.insert(attendanceRecords).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, sessionId: id, athleteId, status: body.status, source: 'manual', reason: body.reason ?? null, createdBy: req.authUser!.id }).returning();
    }
    return rec;
  });

  // Requests
  app.get('/:clubId/attendance/requests', { preHandler: [authenticate, clubContext, requireModule('attendance'), requirePermission('attendance.manage')] }, async (req) => {
    return db.select().from(absenceRequests).where(eq(absenceRequests.clubId, req.ctx!.clubId));
  });
  app.post('/:clubId/attendance/requests/:id/approve', { preHandler: [authenticate, clubContext, requireModule('attendance'), requirePermission('attendance.manage')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ note: z.string().optional() }).parse(req.body);
    return db.transaction(async (tx) => {
      const [r] = await tx.select().from(absenceRequests).where(and(eq(absenceRequests.id, id), eq(absenceRequests.clubId, ctx.clubId))).for('update');
      if (!r || r.status !== 'pending') throw new AppError('REQUEST_NOT_PENDING', 409, 'Request not pending');
      const affected: any[] = [];
      if (r.sessionId) {
        const [rec] = await tx.select().from(attendanceRecords).where(and(eq(attendanceRecords.sessionId, r.sessionId), eq(attendanceRecords.athleteId, r.athleteId)));
        if (rec && rec.status !== 'present') {
          const [u] = await tx.update(attendanceRecords).set({ status: 'justified', source: 'justification', reason: r.reason, updatedAt: new Date() }).where(eq(attendanceRecords.id, rec.id)).returning();
          await tx.insert(attendanceRecordChanges).values({ recordId: rec.id, changedBy: req.authUser!.id, before: rec, after: u, reason: r.reason });
          affected.push(u);
        }
      }
      const [u] = await tx.update(absenceRequests).set({ status: 'approved', reviewedBy: req.authUser!.id, reviewedAt: new Date(), reviewNote: body.note ?? null, updatedAt: new Date() }).where(eq(absenceRequests.id, id)).returning();
      return { request: u, affectedRecords: affected };
    });
  });
  app.post('/:clubId/attendance/requests/:id/reject', { preHandler: [authenticate, clubContext, requireModule('attendance'), requirePermission('attendance.manage')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ note: z.string().min(1) }).parse(req.body);
    const [r] = await db.select().from(absenceRequests).where(and(eq(absenceRequests.id, id), eq(absenceRequests.clubId, ctx.clubId)));
    if (!r || r.status !== 'pending') throw new AppError('REQUEST_NOT_PENDING', 409, 'Request not pending');
    const [u] = await db.update(absenceRequests).set({ status: 'rejected', reviewedBy: req.authUser!.id, reviewedAt: new Date(), reviewNote: body.note, updatedAt: new Date() }).where(eq(absenceRequests.id, id)).returning();
    return u;
  });
  app.get('/:clubId/attendance/justify-link', { preHandler: [authenticate, clubContext, requireModule('attendance')] }, async (req) => {
    const ctx = req.ctx!;
    const [club] = await db.select().from((await import('../../db/schema/index.js')).clubs).where(eq((await import('../../db/schema/index.js')).clubs.id, ctx.clubId));
    const [tenant] = await db.select().from((await import('../../db/schema/index.js')).tenants).where(eq((await import('../../db/schema/index.js')).tenants.id, ctx.tenantId));
    return { url: `${env.WEB_ORIGIN}/a/justify?c=${tenant.slug}.${club.slug}` };
  });
};
import { and, eq, lte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { attendanceSchedules, attendanceSessions, attendanceSessionDivisions, attendanceRecords, absenceRequests } from '../db/schema/index.js';
import { env } from '../config/env.js';
import { eligibleAthleteIds } from '../modules/attendance/attendance.service.js';
import { withAdvisoryLock } from '../lib/locks.js';

function combine(dateStr: string, timeStr: string): Date {
  return new Date(`${dateStr}T${timeStr.length === 5 ? timeStr + ':00' : timeStr}Z`);
}

export async function generateSessions() {
  return withAdvisoryLock('sclub:attendance:generate', async () => {
    const schedules = await db.select().from(attendanceSchedules).where(eq(attendanceSchedules.isActive, true));
    const today = new Date();
    let created = 0;
    for (const s of schedules) {
      for (let i = 0; i < env.ATTENDANCE_GENERATE_DAYS_AHEAD; i++) {
        const d = new Date(today.getTime() + i * 86400_000);
        const dateStr = d.toISOString().slice(0, 10);
        if (s.validFrom > dateStr) continue;
        if (s.validTo && s.validTo < dateStr) continue;
        const weekday = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
        if (!s.weekdays.includes(weekday)) continue;
        const start = combine(dateStr, s.startTime);
        const end = combine(dateStr, s.endTime);
        const ins = await db.insert(attendanceSessions).values({
          tenantId: s.tenantId, clubId: s.clubId, scheduleId: s.id, title: s.title, eventType: s.eventType,
          venueId: s.venueId, scheduledStart: start, scheduledEnd: end, toleranceMinutes: s.toleranceMinutes,
          checkinOpensAt: new Date(start.getTime() - s.opensMinutesBefore * 60_000), checkinClosesAt: end,
          locationId: (s as any).locationId ?? null, locationName: (s as any).locationName ?? null,
          locationLat: s.locationLat, locationLng: s.locationLng, geofenceRadiusMeters: s.geofenceRadiusMeters ?? 1000,
          locationRequired: env.ATTENDANCE_LOCATION_REQUIRED,
        }).onConflictDoNothing().returning({ id: attendanceSessions.id });
        if (ins.length) {
          created++;
          const divs = await db.select().from(attendanceSessionDivisions).where(eq(attendanceSessionDivisions.sessionId, s.id));
          if (divs.length) await db.insert(attendanceSessionDivisions).values(divs.map((dv) => ({ sessionId: ins[0].id, divisionId: dv.divisionId }))).onConflictDoNothing();
        }
      }
    }
    return { created };
  });
}

export async function autoClose() {
  return withAdvisoryLock('sclub:attendance:autoClose', async () => {
    const now = new Date();
    const graceMs = env.ATTENDANCE_AUTO_CLOSE_GRACE_MINUTES * 60_000;
    const open = await db.select().from(attendanceSessions).where(and(eq(attendanceSessions.status, 'open'), lte(attendanceSessions.checkinClosesAt, new Date(now.getTime() - graceMs))));
    let closed = 0;
    for (const s of open) {
      const eligible = await eligibleAthleteIds(s.id, now);
      const existing = await db.select().from(attendanceRecords).where(eq(attendanceRecords.sessionId, s.id));
      const have = new Set(existing.map((e) => e.athleteId));
      for (const athleteId of eligible.filter((a) => !have.has(a))) {
        const req = await db.query.absenceRequests.findFirst({ where: and(eq(absenceRequests.athleteId, athleteId), eq(absenceRequests.requestedDate, s.scheduledStart.toISOString().slice(0, 10)), eq(absenceRequests.status, 'approved')) });
        await db.insert(attendanceRecords).values({ tenantId: s.tenantId, clubId: s.clubId, sessionId: s.id, athleteId, status: req ? 'justified' : 'absent', source: req ? 'justification' : 'system_close' });
      }
      // auto-resolve location by majority if missing
      let resolvedLocation: any = {};
      if (s.locationLat == null || s.locationLng == null) {
        const pts = existing.filter((r) => r.locationLat != null && r.locationLng != null).map((r) => ({ lat: Number(r.locationLat), lng: Number(r.locationLng) }));
        if (pts.length) {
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
          if (best && best.count >= Math.ceil(pts.length / 2)) resolvedLocation = { locationLat: String(best.lat.toFixed(6)), locationLng: String(best.lng.toFixed(6)) };
        }
      }
      await db.update(attendanceSessions).set({ status: 'closed', closedAt: now, closedBy: null, ...resolvedLocation, updatedAt: new Date() }).where(eq(attendanceSessions.id, s.id));
      closed++;
    }
    return { closed };
  });
}
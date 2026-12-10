import { and, eq, inArray, isNull, or, lte, gte, sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { attendanceSessions, attendanceSessionDivisions, rosterEntries, venues } from '../../db/schema/index.js';
import { env } from '../../config/env.js';
import { haversineMeters } from '../../lib/geo.js';
import { AppError } from '../../lib/errors.js';

export function computeStatus(scanAt: Date, s: { scheduledStart: Date; openedAt: Date | null; checkinOpensAt: Date; toleranceMinutes: number; checkinClosesAt: Date }): 'present' | 'late' | 'closed' {
  if (scanAt > s.checkinClosesAt) return 'closed';
  const base = s.openedAt && s.openedAt > s.checkinOpensAt ? s.openedAt : s.scheduledStart;
  const threshold = new Date(base.getTime() + s.toleranceMinutes * 60_000);
  return scanAt <= threshold ? 'present' : 'late';
}

export async function eligibleAthleteIds(sessionId: string, date: Date): Promise<string[]> {
  const [s] = await db.select().from(attendanceSessions).where(eq(attendanceSessions.id, sessionId));
  if (!s) return [];
  const divs = await db.select().from(attendanceSessionDivisions).where(eq(attendanceSessionDivisions.sessionId, sessionId));
  if (!divs.length) return [];
  const dateStr = date.toISOString().slice(0, 10);
  const rows = await db.select({ athleteId: rosterEntries.athleteId }).from(rosterEntries).where(and(
    eq(rosterEntries.clubId, s.clubId),
    inArray(rosterEntries.divisionId, divs.map((d) => d.divisionId)),
    or(isNull(rosterEntries.leftOn), gte(rosterEntries.leftOn, dateStr)),
    lte(rosterEntries.joinedOn, dateStr),
  ));
  return [...new Set(rows.map((r) => r.athleteId))];
}

export type GeofenceMatch = { session: typeof attendanceSessions.$inferSelect; distance: number | null };

export async function resolveGeofence(input: {
  tenantId: string; athleteId: string; clubId?: string; lat: number; lng: number; accuracy: number; now?: Date;
}): Promise<{ matches: GeofenceMatch[]; error?: 'OUT_OF_GEOFENCE' | 'LOCATION_TOO_IMPRECISE' }> {
  const now = input.now ?? new Date();
  if (input.accuracy > env.ATTENDANCE_LOCATION_ACCURACY_METERS) return { matches: [], error: 'LOCATION_TOO_IMPRECISE' };
  const where = [
    eq(attendanceSessions.tenantId, input.tenantId),
    eq(attendanceSessions.status, 'open'),
    lte(attendanceSessions.checkinOpensAt, now),
    gte(attendanceSessions.checkinClosesAt, now),
  ];
  if (input.clubId) where.push(eq(attendanceSessions.clubId, input.clubId));
  const sessions = await db.select().from(attendanceSessions).where(and(...where));
  const matches: GeofenceMatch[] = [];
  for (const s of sessions) {
    const eligible = await eligibleAthleteIds(s.id, now);
    if (!eligible.includes(input.athleteId)) continue;
    if (!s.locationRequired) { matches.push({ session: s, distance: null }); continue; }
    if (!s.venueId) continue;
    const [v] = await db.select().from(venues).where(eq(venues.id, s.venueId));
    if (!v || v.latitude == null || v.longitude == null) continue;
    const distance = haversineMeters(input.lat, input.lng, Number(v.latitude), Number(v.longitude));
    const radius = s.geofenceRadiusMeters ?? env.ATTENDANCE_GEOFENCE_RADIUS_METERS;
    if (distance <= radius + input.accuracy) matches.push({ session: s, distance });
  }
  if (!matches.length) return { matches: [], error: 'OUT_OF_GEOFENCE' };
  return { matches };
}
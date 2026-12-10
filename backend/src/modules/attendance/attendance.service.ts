import { and, eq, inArray, isNull, or, lte, gte, sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { attendanceSessions, attendanceSessionDivisions, rosterEntries, venues } from '../../db/schema/index.js';
import { env } from '../../config/env.js';
import { haversineMeters } from '../../lib/geo.js';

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

export type GeofenceMatch = { session: typeof attendanceSessions.$inferSelect; distance: number | null; needsLocationResolution?: boolean; primary?: boolean };

async function sessionPoint(s: typeof attendanceSessions.$inferSelect): Promise<{ lat: number; lng: number } | null> {
  if (s.locationLat != null && s.locationLng != null) return { lat: Number(s.locationLat), lng: Number(s.locationLng) };
  if (!s.venueId) return null;
  const [v] = await db.select().from(venues).where(eq(venues.id, s.venueId));
  if (!v || v.latitude == null || v.longitude == null) return null;
  return { lat: Number(v.latitude), lng: Number(v.longitude) };
}

export async function resolveGeofence(input: {
  tenantId: string; athleteId: string; clubId?: string; lat: number; lng: number; accuracy: number; now?: Date;
}): Promise<{ matches: GeofenceMatch[]; error?: 'LOCATION_TOO_IMPRECISE' | 'NO_OPEN_SESSION' | 'OUT_OF_GEOFENCE' }> {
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

  // candidate sessions where athlete is eligible (division/date/time match via session window+roster)
  const candidates: Array<{ session: typeof attendanceSessions.$inferSelect; distance: number | null; hasPoint: boolean; primary: boolean }> = [];
  for (const s of sessions) {
    const divs = await db.select().from(attendanceSessionDivisions).where(eq(attendanceSessionDivisions.sessionId, s.id));
    if (!divs.length) continue;
    const dateStr = now.toISOString().slice(0, 10);
    const rosterRows = await db.select({ athleteId: rosterEntries.athleteId, divisionId: rosterEntries.divisionId, isBillingPrimary: rosterEntries.isBillingPrimary }).from(rosterEntries).where(and(
      eq(rosterEntries.clubId, s.clubId),
      eq(rosterEntries.athleteId, input.athleteId),
      inArray(rosterEntries.divisionId, divs.map((d) => d.divisionId)),
      or(isNull(rosterEntries.leftOn), gte(rosterEntries.leftOn, dateStr)),
      lte(rosterEntries.joinedOn, dateStr),
    ));
    if (!rosterRows.length) continue;
    const primary = rosterRows.some((r) => r.isBillingPrimary);
    const point = await sessionPoint(s);
    const distance = point ? haversineMeters(input.lat, input.lng, point.lat, point.lng) : null;
    candidates.push({ session: s, distance, hasPoint: !!point, primary });
  }

  if (!candidates.length) return { matches: [], error: 'NO_OPEN_SESSION' };

  // If multiple sessions match (same athlete in multiple divisions), prefer primary division, then closest distance, then earliest start.
  candidates.sort((a, b) => Number(b.primary) - Number(a.primary) || (a.distance ?? 1e9) - (b.distance ?? 1e9) || a.session.scheduledStart.getTime() - b.session.scheduledStart.getTime());

  const withPoint = candidates.filter((c) => c.hasPoint);
  const withoutPoint = candidates.filter((c) => !c.hasPoint);

  // If session has defined location, enforce geofence (1km default / session radius).
  if (withPoint.length) {
    const inside = withPoint.filter((c) => {
      const radius = c.session.geofenceRadiusMeters ?? env.ATTENDANCE_GEOFENCE_RADIUS_METERS;
      return (c.distance ?? Infinity) <= radius + input.accuracy;
    });
    if (inside.length) {
      // when total coincidence remains, keep primary-prioritized top match only
      const best = inside[0];
      return { matches: [{ session: best.session, distance: best.distance, primary: best.primary }] };
    }
    // no in-range located session; fall back to unresolved-location session only if it belongs to same top-priority group
    if (withoutPoint.length) {
      const best = withoutPoint[0];
      return { matches: [{ session: best.session, distance: null, needsLocationResolution: true, primary: best.primary }] };
    }
    return { matches: [], error: 'OUT_OF_GEOFENCE' };
  }

  // No defined venue/location: register attendance and capture location; location will be auto-resolved later.
  const best = withoutPoint[0];
  return { matches: [{ session: best.session, distance: null, needsLocationResolution: true, primary: best.primary }] };
}

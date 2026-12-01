import { and, eq, gte, lte } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { attendanceSessions, attendanceRecords, attendanceSessionDivisions, athletes, divisions } from '../../db/schema/index.js';
import { registerReportProvider } from '../reports/registry.js';

export function registerAttendanceReport() {
  registerReportProvider({ module: 'attendance', tabKey: 'attendance', label: 'Asistencia', permission: 'attendance.read', basePath: '/attendance' });
}

export async function attendanceReport(ctx: { tenantId: string; clubId: string }, q: { from?: string; to?: string; divisionId?: string; eventType?: string }) {
  const from = q.from ? new Date(q.from) : new Date(Date.now() - 30 * 86400_000);
  const to = q.to ? new Date(q.to) : new Date();
  const sessions = await db.select().from(attendanceSessions).where(and(
    eq(attendanceSessions.clubId, ctx.clubId),
    gte(attendanceSessions.scheduledStart, from), lte(attendanceSessions.scheduledStart, to),
  ));
  const rows: any[] = [];
  for (const s of sessions) {
    const recs = await db.select().from(attendanceRecords).where(eq(attendanceRecords.sessionId, s.id));
    const divs = await db.select().from(attendanceSessionDivisions).where(eq(attendanceSessionDivisions.sessionId, s.id));
    for (const r of recs) {
      const [a] = await db.select().from(athletes).where(eq(athletes.id, r.athleteId));
      rows.push([s.title, s.scheduledStart.toISOString().slice(0, 10), a ? `${a.firstName} ${a.lastName}` : r.athleteId, r.status, r.source, r.checkedInAt?.toISOString() ?? '']);
    }
  }
  return { headers: ['Sesión', 'Fecha', 'Atleta', 'Estado', 'Origen', 'Check-in'], rows };
}
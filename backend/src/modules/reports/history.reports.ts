import { and, eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { seasonSnapshots } from '../../db/schema/index.js';
import { registerReportProvider } from '../reports/registry.js';

export function registerHistoryReport() {
  registerReportProvider({ module: 'history', tabKey: 'history', label: 'Históricos', permission: 'history.read', basePath: '/history' });
}

export async function historyReport(ctx: { clubId: string }, q: { seasonId?: string }) {
  const rows = q.seasonId
    ? await db.select().from(seasonSnapshots).where(and(eq(seasonSnapshots.seasonId, q.seasonId)))
    : [];
  return {
    headers: ['Temporada', 'Sujeto', 'Datos'],
    rows: rows.map((r) => [r.seasonId, `${r.subjectType}:${r.subjectId}`, JSON.stringify(r.data)]),
  };
}
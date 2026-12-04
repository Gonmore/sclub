import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { clubModules } from '../../db/schema/index.js';
import { authenticate } from '../../plugins/auth.js';
import { clubContext, requirePermission } from '../../plugins/tenant-context.js';
import { toCsv } from '../../lib/csv.js';
import { listReportProviders } from './registry.js';
import { baseRoster, baseStaff, baseCompetitions, baseInventory } from './base.reports.js';
import { registerAttendanceReport, attendanceReport } from './attendance.reports.js';
import { registerFinanceReport, financeReport } from './finance.reports.js';
import { registerHistoryReport, historyReport } from './history.reports.js';

registerAttendanceReport();
registerFinanceReport();
registerHistoryReport();

function hasPerm(ctx: any, perm: string): boolean {
  if (ctx.isTenantAdmin || ctx.isClubAdmin) return true;
  if (ctx.perms.get('*')?.has(perm)) return true;
  for (const [, set] of ctx.perms) if (set.has(perm)) return true;
  return false;
}

function sendCsv(reply: any, headers: string[], rows: any[][]) {
  reply.header('Content-Type', 'text/csv; charset=utf-8');
  reply.header('Content-Disposition', 'attachment; filename="reporte.csv"');
  return '\uFEFF' + toCsv(headers, rows);
}

export const reportsRoutes: FastifyPluginAsync = async (app) => {
  app.get('/:clubId/reports/tabs', { preHandler: [authenticate, clubContext, requirePermission('reports.read')] }, async (req) => {
    const ctx = req.ctx!;
    const mods = await db.select().from(clubModules).where(eq(clubModules.clubId, ctx.clubId));
    const enabled = new Set(mods.map((m) => m.module));
    const tabs = [{ key: 'base', label: 'Base' }];
    for (const p of listReportProviders()) {
      if (enabled.has(p.module) && hasPerm(ctx, p.permission)) tabs.push({ key: p.tabKey, label: p.label });
    }
    return tabs;
  });

  app.get('/:clubId/reports/attendance', { preHandler: [authenticate, clubContext, requirePermission('reports.read')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const q = z.object({ from: z.string().optional(), to: z.string().optional(), divisionId: z.string().optional(), eventType: z.string().optional(), format: z.string().optional() }).parse(req.query);
    const data = await attendanceReport(ctx, q);
    if (q.format === 'csv') return sendCsv(reply, data.headers, data.rows);
    return data;
  });

  app.get('/:clubId/reports/finance', { preHandler: [authenticate, clubContext, requirePermission('reports.read')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const q = z.object({ from: z.string().optional(), to: z.string().optional(), groupBy: z.string().optional(), format: z.string().optional() }).parse(req.query);
    const data = await financeReport(ctx, q);
    if (q.format === 'csv') return sendCsv(reply, data.headers, data.rows);
    return data;
  });

  app.get('/:clubId/reports/history', { preHandler: [authenticate, clubContext, requirePermission('reports.read')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const q = z.object({ kind: z.string().optional(), seasonId: z.string().uuid().optional(), divisionId: z.string().uuid().optional(), from: z.string().optional(), to: z.string().optional(), format: z.string().optional() }).parse(req.query);
    const data = await historyReport(ctx, q);
    if (q.format === 'csv') return sendCsv(reply, data.headers, data.rows);
    return data;
  });

  app.get('/:clubId/reports/base/:tab', { preHandler: [authenticate, clubContext, requirePermission('reports.read')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const { tab } = z.object({ tab: z.string() }).parse(req.params);
    const q = z.object({ divisionId: z.string().optional(), branch: z.string().optional(), seasonId: z.string().optional(), format: z.string().optional(), from: z.string().optional(), to: z.string().optional(), eventType: z.string().optional() }).parse(req.query);
    let data: { headers: string[]; rows: any[][] };
    if (tab === 'roster') data = await baseRoster(ctx, q);
    else if (tab === 'staff') data = await baseStaff(ctx);
    else if (tab === 'competitions') data = await baseCompetitions(ctx, q);
    else if (tab === 'inventory') data = await baseInventory(ctx);
    else if (tab === 'attendance') data = await attendanceReport(ctx, q);
    else throw new (await import('../../lib/errors.js')).AppError('NOT_FOUND', 404, 'Report not found');
    if (q.format === 'csv') return sendCsv(reply, data.headers, data.rows);
    return { headers: data.headers, rows: data.rows };
  });
};
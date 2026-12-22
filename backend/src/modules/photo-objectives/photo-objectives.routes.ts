import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { and, count, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { clubs, divisions, athletes, rosterEntries, files, photoObjectives, photoObjectiveFiles } from '../../db/schema/index.js';
import { authenticate } from '../../plugins/auth.js';
import { clubContext, requirePermission } from '../../plugins/tenant-context.js';
import { AppError } from '../../lib/errors.js';

export const photoObjectivesRoutes: FastifyPluginAsync = async (app) => {
  app.get('/:clubId/photo-objectives', { preHandler: [authenticate, clubContext] }, async (req) => {
    const ctx = req.ctx!;
    const q = z.object({ divisionId: z.string().uuid().optional(), scope: z.enum(['club','division','athlete']).optional(), athleteId: z.string().uuid().optional() }).parse(req.query);
    const conds = [eq(photoObjectives.clubId, ctx.clubId), eq(photoObjectives.isActive, true)];
    if (q.divisionId) conds.push(eq(photoObjectives.divisionId, q.divisionId));
    if (q.scope) conds.push(eq(photoObjectives.scope, q.scope));
    const objs = await db.select().from(photoObjectives).where(and(...conds)).orderBy(photoObjectives.sortOrder, photoObjectives.createdAt);
    const out = [];
    for (const o of objs) {
      let current = 0;
      if (o.scope === 'athlete') {
        if (q.athleteId) {
          const rows = await db.select({ c: count() }).from(photoObjectiveFiles).where(and(eq(photoObjectiveFiles.objectiveId, o.id), eq(photoObjectiveFiles.athleteId, q.athleteId)));
          current = Number(rows[0] && rows[0].c ? rows[0].c : 0);
        } else {
          const links = await db.select().from(photoObjectiveFiles).where(eq(photoObjectiveFiles.objectiveId, o.id));
          const byAth = new Map();
          for (const l of links) if (l.athleteId) byAth.set(l.athleteId, (byAth.get(l.athleteId) || 0) + 1);
          const aths = await db.select({ id: athletes.id }).from(athletes).innerJoin(rosterEntries, eq(rosterEntries.athleteId, athletes.id)).where(and(eq(rosterEntries.clubId, ctx.clubId), isNull(rosterEntries.leftOn)));
          const total = new Set(aths.map((a) => a.id)).size;
          const done = [...byAth.entries()].filter((e) => e[1] >= o.targetCount).length;
          out.push(Object.assign({}, o, { current: done, target: o.targetCount, totalAthletes: total, completedAthletes: done }));
          continue;
        }
      } else {
        const rows = await db.select({ c: count() }).from(photoObjectiveFiles).where(eq(photoObjectiveFiles.objectiveId, o.id));
        current = Number(rows[0] && rows[0].c ? rows[0].c : 0);
      }
      out.push(Object.assign({}, o, { current, target: o.targetCount }));
    }
    return out;
  });

  app.post('/:clubId/photo-objectives', { preHandler: [authenticate, clubContext, requirePermission('club.manage')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const body = z.object({
      divisionId: z.string().uuid().optional().nullable(),
      scope: z.enum(['club','division','athlete']).default('club'),
      kind: z.enum(['image','document']).default('image'),
      code: z.string().min(1).max(60),
      name: z.string().min(1).max(120),
      description: z.string().max(500).optional(),
      targetCount: z.number().int().min(1).max(100).default(1),
      sortOrder: z.number().int().optional(),
    }).parse(req.body);
    if (body.divisionId) {
      const d = await db.query.divisions.findFirst({ where: and(eq(divisions.id, body.divisionId), eq(divisions.clubId, ctx.clubId)) });
      if (!d) throw new AppError('NOT_FOUND', 404, 'Division not found');
    }
    const [row] = await db.insert(photoObjectives).values({
      tenantId: ctx.tenantId, clubId: ctx.clubId, divisionId: body.divisionId || null,
      scope: body.scope, kind: body.kind, code: body.code, name: body.name,
      description: body.description || null, targetCount: body.targetCount, sortOrder: body.sortOrder || 0,
      createdBy: req.authUser!.id,
    }).returning();
    return reply.status(201).send(row);
  });

  app.patch('/:clubId/photo-objectives/:id', { preHandler: [authenticate, clubContext, requirePermission('club.manage')] }, async (req) => {
    const ctx = req.ctx!;
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({
      name: z.string().min(1).max(120).optional(),
      description: z.string().max(500).nullable().optional(),
      targetCount: z.number().int().min(1).max(100).optional(),
      sortOrder: z.number().int().optional(),
      isActive: z.boolean().optional(),
      kind: z.enum(['image','document']).optional(),
    }).parse(req.body);
    const [row] = await db.update(photoObjectives).set(Object.assign({}, body, { updatedAt: new Date() })).where(and(eq(photoObjectives.id, id), eq(photoObjectives.clubId, ctx.clubId))).returning();
    if (!row) throw new AppError('NOT_FOUND', 404, 'Objective not found');
    return row;
  });

  app.delete('/:clubId/photo-objectives/:id', { preHandler: [authenticate, clubContext, requirePermission('club.manage')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const [row] = await db.update(photoObjectives).set({ isActive: false, updatedAt: new Date() }).where(and(eq(photoObjectives.id, id), eq(photoObjectives.clubId, ctx.clubId))).returning();
    if (!row) throw new AppError('NOT_FOUND', 404, 'Objective not found');
    return reply.status(204).send();
  });

  app.post('/:clubId/photo-objectives/:id/files', { preHandler: [authenticate, clubContext] }, async (req, reply) => {
    const ctx = req.ctx!;
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ fileId: z.string().uuid(), athleteId: z.string().uuid().optional() }).parse(req.body);
    const obj = await db.query.photoObjectives.findFirst({ where: and(eq(photoObjectives.id, id), eq(photoObjectives.clubId, ctx.clubId)) });
    if (!obj) throw new AppError('NOT_FOUND', 404, 'Objective not found');
    const file = await db.query.files.findFirst({ where: and(eq(files.id, body.fileId), eq(files.clubId, ctx.clubId)) });
    if (!file || file.status !== 'ready') throw new AppError('FILE_NOT_READY', 409, 'File not ready');
    if (body.athleteId) {
      const a = await db.query.athletes.findFirst({ where: eq(athletes.id, body.athleteId) });
      if (!a) throw new AppError('NOT_FOUND', 404, 'Athlete not found');
    }
    const [row] = await db.insert(photoObjectiveFiles).values({
      tenantId: ctx.tenantId, clubId: ctx.clubId, objectiveId: id, fileId: body.fileId,
      athleteId: body.athleteId || null, createdBy: req.authUser!.id,
    }).returning();
    return reply.status(201).send(row);
  });

  app.delete('/:clubId/photo-objectives/:id/files/:fileId', { preHandler: [authenticate, clubContext, requirePermission('club.manage')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const { id, fileId } = z.object({ id: z.string().uuid(), fileId: z.string().uuid() }).parse(req.params);
    await db.delete(photoObjectiveFiles).where(and(eq(photoObjectiveFiles.objectiveId, id), eq(photoObjectiveFiles.fileId, fileId), eq(photoObjectiveFiles.clubId, ctx.clubId)));
    return reply.status(204).send();
  });
};

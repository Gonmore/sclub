import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { eq, isNull, or } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { disciplines, disciplinePositions, disciplineEventTypes, disciplineFormations } from '../../db/schema/index.js';
import { tenantMemberships } from '../../db/schema/index.js';
import { authenticate } from '../../plugins/auth.js';
import { assertTenantAdmin, loadTenant } from '../../plugins/tenant-context.js';
import { AppError } from '../../lib/errors.js';

export const disciplinesRoutes: FastifyPluginAsync = async (app) => {
  app.get('/', { preHandler: [authenticate] }, async (req) => {
    const memberships = await db.select({ tenantId: tenantMemberships.tenantId }).from(tenantMemberships)
      .where(eq(tenantMemberships.userId, req.authUser!.id));
    const tenantIds = memberships.map((m) => m.tenantId);
    const rows = await db.select().from(disciplines).where(
      tenantIds.length ? or(isNull(disciplines.tenantId), ...tenantIds.map((id) => eq(disciplines.tenantId, id))) : isNull(disciplines.tenantId),
    );
    return rows;
  });

  app.get('/:id', { preHandler: [authenticate] }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const d = await db.query.disciplines.findFirst({ where: eq(disciplines.id, id) });
    if (!d) throw new AppError('NOT_FOUND', 404, 'Discipline not found');
    const [positions, eventTypes, formations] = await Promise.all([
      db.select().from(disciplinePositions).where(eq(disciplinePositions.disciplineId, id)),
      db.select().from(disciplineEventTypes).where(eq(disciplineEventTypes.disciplineId, id)),
      db.select().from(disciplineFormations).where(eq(disciplineFormations.disciplineId, id)),
    ]);
    return { ...d, positions, eventTypes, formations };
  });
};

const customDisciplineSchema = z.object({
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(80),
  periods: z.array(z.object({ code: z.string(), label: z.string(), minutes: z.number().nullable() })).min(1),
  playersOnField: z.number().int().min(1),
  maxCallups: z.number().int().min(1),
  maxSubstitutions: z.number().int().nullable().optional(),
  tracksMinutes: z.boolean().optional(),
  positions: z.array(z.object({ code: z.string(), name: z.string(), line: z.string().optional() })).optional(),
  eventTypes: z.array(z.object({ code: z.string(), name: z.string(), statKey: z.string(), relatedRole: z.string().optional(), removesPlayer: z.boolean().optional() })).optional(),
  formations: z.array(z.object({ name: z.string(), slots: z.array(z.object({ index: z.number(), positionCode: z.string(), x: z.number(), y: z.number() })) })).optional(),
});

export const tenantDisciplinesRoutes: FastifyPluginAsync = async (app) => {
  app.post('/', { preHandler: [authenticate] }, async (req, reply) => {
    const { tenantId } = z.object({ tenantId: z.string().uuid() }).parse(req.params);
    await loadTenant(tenantId);
    await assertTenantAdmin(req, tenantId);
    const body = customDisciplineSchema.parse(req.body);
    const exists = await db.query.disciplines.findFirst({ where: or(eq(disciplines.code, body.code), eq(disciplines.name, body.name)) });
    const dup = await db.select().from(disciplines).where(eq(disciplines.tenantId, tenantId));
    if (dup.some((d) => d.code === body.code)) throw new AppError('DISCIPLINE_CODE_TAKEN', 409, 'Discipline code already exists');
    const [created] = await db.insert(disciplines).values({
      tenantId, code: body.code, name: body.name, periods: body.periods,
      playersOnField: body.playersOnField, maxCallups: body.maxCallups,
      maxSubstitutions: body.maxSubstitutions ?? null, tracksMinutes: body.tracksMinutes ?? true,
    }).returning();
    if (body.positions?.length) await db.insert(disciplinePositions).values(body.positions.map((p) => ({ ...p, disciplineId: created.id })));
    if (body.eventTypes?.length) await db.insert(disciplineEventTypes).values(body.eventTypes.map((e) => ({ ...e, disciplineId: created.id })));
    if (body.formations?.length) await db.insert(disciplineFormations).values(body.formations.map((f) => ({ ...f, disciplineId: created.id })));
    return reply.status(201).send(created);
  });
};
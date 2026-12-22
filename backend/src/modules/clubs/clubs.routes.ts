import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { clubs, clubModules, divisions, venues, disciplines } from '../../db/schema/index.js';
import { tenants } from '../../db/schema/index.js';
import { authenticate } from '../../plugins/auth.js';
import { assertTenantAdmin, clubContext, loadTenant, requirePermission, requireTenantAdmin } from '../../plugins/tenant-context.js';
import { AppError } from '../../lib/errors.js';
import { audit } from '../../lib/audit.js';
import { pageToOffset, paged, paginationQuerySchema } from '../../lib/pagination.js';

const createClubSchema = z.object({
  name: z.string().min(2).max(120),
  shortName: z.string().max(30).optional(),
  slug: z.string().min(3).max(80).regex(/^[a-z0-9-]+$/),
  disciplineId: z.string().uuid(),
  primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  secondaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  city: z.string().max(80).optional(),
  foundedOn: z.string().optional(),
  logoFileId: z.string().uuid().optional(),
});

export const tenantClubsRoutes: FastifyPluginAsync = async (app) => {
  app.get('/', { preHandler: [authenticate] }, async (req) => {
    const { tenantId } = z.object({ tenantId: z.string().uuid() }).parse(req.params);
    const q = paginationQuerySchema.extend({ status: z.string().optional() }).parse(req.query);
    await loadTenant(tenantId);
    const where = q.status ? and(eq(clubs.tenantId, tenantId), eq(clubs.status, q.status as any)) : eq(clubs.tenantId, tenantId);
    const { limit, offset } = pageToOffset(q);
    const [rows, countRows, tenant] = await Promise.all([
      db.select().from(clubs).where(where).limit(limit).offset(offset),
      db.select({ total: sql<number>`count(*)::int` }).from(clubs).where(where),
      db.query.tenants.findFirst({ where: eq(tenants.id, tenantId) }),
    ]);
    const used = await db.select({ total: sql<number>`count(*)::int` }).from(clubs).where(and(eq(clubs.tenantId, tenantId), eq(clubs.status, 'active')));
    const mods = await db.select().from(clubModules).where(eq(clubModules.tenantId, tenantId));
    const data = rows.map((r) => ({ ...r, modules: mods.filter((m) => m.clubId === r.id).map((m) => m.module) }));
    return { ...paged(data, countRows[0]?.total ?? 0, q), quota: { limit: tenant!.maxClubs, used: used[0]?.total ?? 0 } };
  });

  app.post('/', { preHandler: [authenticate] }, async (req, reply) => {
    const { tenantId } = z.object({ tenantId: z.string().uuid() }).parse(req.params);
    await loadTenant(tenantId);
    await assertTenantAdmin(req, tenantId);
    const body = createClubSchema.parse(req.body);
    const disc = await db.query.disciplines.findFirst({ where: eq(disciplines.id, body.disciplineId) });
    if (!disc) throw new AppError('VALIDATION_ERROR', 422, 'Discipline not found');
    const result = await db.transaction(async (tx) => {
      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, tenantId)).for('update');
      const used = await tx.select({ total: sql<number>`count(*)::int` }).from(clubs).where(and(eq(clubs.tenantId, tenantId), eq(clubs.status, 'active')));
      if ((used[0]?.total ?? 0) >= tenant.maxClubs) {
        throw new AppError('QUOTA_CLUBS_EXCEEDED', 409, 'Club quota exceeded', { limit: tenant.maxClubs, used: used[0]?.total ?? 0 });
      }
      const dup = await tx.query.clubs.findFirst({ where: and(eq(clubs.tenantId, tenantId), eq(clubs.slug, body.slug)) });
      if (dup) throw new AppError('SLUG_TAKEN', 409, 'Club slug already exists');
      const [club] = await tx.insert(clubs).values({
        tenantId, disciplineId: body.disciplineId, name: body.name, shortName: body.shortName ?? null,
        slug: body.slug, logoFileId: body.logoFileId ?? null, primaryColor: body.primaryColor ?? null,
        secondaryColor: body.secondaryColor ?? null, city: body.city ?? null,
        foundedOn: body.foundedOn ?? null, status: 'active',
      }).returning();
      await audit({ tenantId, clubId: club.id, actorType: 'user', actorUserId: req.authUser!.id, action: 'club.create', entityType: 'club', entityId: club.id, after: club, ip: req.ip }, tx);
      return club;
    });
    return reply.status(201).send(result);
  });
};

const patchClubSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  shortName: z.string().max(30).nullable().optional(),
  primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).nullable().optional(),
  secondaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).nullable().optional(),
  city: z.string().max(80).nullable().optional(),
  foundedOn: z.string().nullable().optional(),
  logoFileId: z.string().uuid().nullable().optional(),
});

const divisionSchema = z.object({
  branch: z.enum(['male', 'female', 'mixed']),
  name: z.string().trim().min(1).max(60),
  kind: z.enum(['school', 'youth', 'reserve', 'senior']),
  categoryCode: z.string().trim().max(20).optional().transform((v) => v ? v.replace(/\s+/g, '-') : undefined),
  birthYearFrom: z.number().int().optional(),
  birthYearTo: z.number().int().optional(),
  isPaid: z.boolean().optional(),
  monthlyFee: z.string().optional(),
  sortOrder: z.number().int().optional(),
});

const venueSchema = z.object({
  name: z.string().min(1).max(120),
  address: z.string().optional(),
  latitude: z.string().optional(),
  longitude: z.string().optional(),
});

export const clubRoutes: FastifyPluginAsync = async (app) => {
  app.patch('/:clubId', { preHandler: [authenticate, clubContext, requirePermission('club.manage')] }, async (req) => {
    const body = patchClubSchema.parse(req.body);
    const [updated] = await db.update(clubs).set({ ...body, updatedAt: new Date() }).where(eq(clubs.id, req.ctx!.clubId)).returning();
    return updated;
  });

  app.post('/:clubId/archive', { preHandler: [authenticate, clubContext, requireTenantAdmin] }, async (req) => {
    const [updated] = await db.update(clubs).set({ status: 'archived', archivedAt: new Date(), updatedAt: new Date() }).where(eq(clubs.id, req.ctx!.clubId)).returning();
    return updated;
  });

  app.post('/:clubId/restore', { preHandler: [authenticate, clubContext, requireTenantAdmin] }, async (req) => {
    const ctx = req.ctx!;
    const result = await db.transaction(async (tx) => {
      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, ctx.tenantId)).for('update');
      const used = await tx.select({ total: sql<number>`count(*)::int` }).from(clubs).where(and(eq(clubs.tenantId, ctx.tenantId), eq(clubs.status, 'active')));
      if ((used[0]?.total ?? 0) >= tenant.maxClubs) throw new AppError('QUOTA_CLUBS_EXCEEDED', 409, 'Club quota exceeded', { limit: tenant.maxClubs, used: used[0]?.total ?? 0 });
      const [updated] = await tx.update(clubs).set({ status: 'active', archivedAt: null, updatedAt: new Date() }).where(eq(clubs.id, ctx.clubId)).returning();
      return updated;
    });
    return result;
  });

  app.get('/:clubId/modules', { preHandler: [authenticate, clubContext] }, async (req) => {
    const ctx = req.ctx!;
    const rows = await db.select().from(clubModules).where(eq(clubModules.clubId, ctx.clubId));
    const tenant = await db.query.tenants.findFirst({ where: eq(tenants.id, ctx.tenantId) });
    return { modules: rows.map((r) => ({ code: r.module, enabled: true, enabledAt: r.enabledAt })), quota: { limit: tenant!.maxModulesPerClub, used: rows.length } };
  });

  app.put('/:clubId/modules/:code', { preHandler: [authenticate, clubContext, requireTenantAdmin] }, async (req) => {
    const ctx = req.ctx!;
    const { code } = z.object({ code: z.enum(['attendance', 'finance', 'history']) }).parse(req.params);
    const result = await db.transaction(async (tx) => {
      const [tenant] = await tx.select().from(tenants).where(eq(tenants.id, ctx.tenantId)).for('update');
      const existing = await tx.query.clubModules.findFirst({ where: and(eq(clubModules.clubId, ctx.clubId), eq(clubModules.module, code)) });
      if (existing) return existing;
      const rows = await tx.select().from(clubModules).where(eq(clubModules.clubId, ctx.clubId));
      if (rows.length >= tenant.maxModulesPerClub) throw new AppError('QUOTA_MODULES_EXCEEDED', 409, 'Module quota exceeded', { limit: tenant.maxModulesPerClub, used: rows.length });
      const [created] = await tx.insert(clubModules).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, module: code, enabledBy: req.authUser!.id }).returning();
      await audit({ tenantId: ctx.tenantId, clubId: ctx.clubId, actorType: 'user', actorUserId: req.authUser!.id, action: 'club.module.enable', entityType: 'club_module', entityId: ctx.clubId, after: created, ip: req.ip }, tx);
      return created;
    });
    return result;
  });

  app.delete('/:clubId/modules/:code', { preHandler: [authenticate, clubContext, requireTenantAdmin] }, async (req, reply) => {
    const ctx = req.ctx!;
    const { code } = z.object({ code: z.enum(['attendance', 'finance', 'history']) }).parse(req.params);
    await db.delete(clubModules).where(and(eq(clubModules.clubId, ctx.clubId), eq(clubModules.module, code)));
    return reply.status(204).send();
  });

  app.get('/:clubId/divisions', { preHandler: [authenticate, clubContext] }, async (req) => {
    const ctx = req.ctx!;
    const rows = await db.select().from(divisions).where(eq(divisions.clubId, ctx.clubId));
    return ctx.allowedDivisions ? rows.filter((d) => ctx.allowedDivisions!.has(d.id)) : rows;
  });

  app.post('/:clubId/divisions', { preHandler: [authenticate, clubContext, requirePermission('club.manage')] }, async (req, reply) => {
    const ctx = req.ctx!;
    let body: any;
    try { body = divisionSchema.parse(req.body); }
    catch { throw new AppError('VALIDATION_ERROR', 422, 'Revisa los datos de la división: nombre, tipo, años y categoría.'); }
    const dup = await db.query.divisions.findFirst({ where: and(eq(divisions.clubId, ctx.clubId), eq(divisions.branch, body.branch), eq(divisions.name, body.name)) });
    if (dup) throw new AppError('DIVISION_EXISTS', 409, 'Ya existe una división con ese nombre y rama');
    try {
      const [created] = await db.insert(divisions).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, ...body }).returning();
      return reply.status(201).send(created);
    } catch (e: any) {
      throw new AppError('DIVISION_CREATE_FAILED', 422, `No se pudo crear la división: ${e?.message ?? 'error desconocido'}`);
    }
  });

  app.patch('/:clubId/divisions/:id', { preHandler: [authenticate, clubContext, requirePermission('club.manage')] }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = divisionSchema.partial().extend({ isActive: z.boolean().optional() }).parse(req.body);
    const [updated] = await db.update(divisions).set({ ...body, updatedAt: new Date() }).where(and(eq(divisions.id, id), eq(divisions.clubId, req.ctx!.clubId))).returning();
    if (!updated) throw new AppError('NOT_FOUND', 404, 'Division not found');
    return updated;
  });

  app.post('/:clubId/divisions/:id/activate', { preHandler: [authenticate, clubContext, requirePermission('club.manage')] }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const [updated] = await db.update(divisions).set({ isActive: true, updatedAt: new Date() }).where(and(eq(divisions.id, id), eq(divisions.clubId, req.ctx!.clubId))).returning();
    if (!updated) throw new AppError('NOT_FOUND', 404, 'Division not found');
    return updated;
  });

  app.delete('/:clubId/divisions/:id', { preHandler: [authenticate, clubContext, requirePermission('club.manage')] }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    await db.update(divisions).set({ isActive: false, updatedAt: new Date() }).where(and(eq(divisions.id, id), eq(divisions.clubId, req.ctx!.clubId)));
    return { deactivated: true };
  });

  app.get('/:clubId/venues', { preHandler: [authenticate, clubContext] }, async (req) => {
    return db.select().from(venues).where(eq(venues.clubId, req.ctx!.clubId));
  });

  app.post('/:clubId/venues', { preHandler: [authenticate, clubContext, requirePermission('club.manage')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const body = venueSchema.parse(req.body);
    const dup = await db.query.venues.findFirst({ where: and(eq(venues.clubId, ctx.clubId), eq(venues.name, body.name)) });
    if (dup) throw new AppError('VENUE_EXISTS', 409, 'Venue already exists');
    const [created] = await db.insert(venues).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, ...body }).returning();
    return reply.status(201).send(created);
  });

  app.patch('/:clubId/venues/:id', { preHandler: [authenticate, clubContext, requirePermission('club.manage')] }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = venueSchema.partial().parse(req.body);
    const [updated] = await db.update(venues).set({ ...body, updatedAt: new Date() }).where(and(eq(venues.id, id), eq(venues.clubId, req.ctx!.clubId))).returning();
    if (!updated) throw new AppError('NOT_FOUND', 404, 'Venue not found');
    return updated;
  });
};
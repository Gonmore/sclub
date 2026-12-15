import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { athletes, athleteGuardians, rosterEntries, divisions, injuries } from '../../db/schema/index.js';
import { desc } from 'drizzle-orm';
import { authenticate } from '../../plugins/auth.js';
import { requireDivisionPermission } from '../../plugins/tenant-context.js';
import { clubContext, requirePermission } from '../../plugins/tenant-context.js';
import { AppError } from '../../lib/errors.js';
import { audit } from '../../lib/audit.js';
import { pageToOffset, paged, paginationQuerySchema } from '../../lib/pagination.js';

function birthYear(dateStr: string): number { return Number(dateStr.slice(0, 4)); }
function ageOn(dateStr: string, today = new Date()): number {
  const b = new Date(dateStr);
  let a = today.getUTCFullYear() - b.getUTCFullYear();
  const m = today.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && today.getUTCDate() < b.getUTCDate())) a--;
  return a;
}

const guardianSchema = z.object({
  fullName: z.string().min(1).max(160),
  relationship: z.string().min(1).max(40),
  phone: z.string().min(1).max(30),
  email: z.string().email().optional(),
  documentNumber: z.string().max(40).optional(),
  isPrimary: z.boolean().optional(),
});

const createAthleteSchema = z.object({
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  documentType: z.string().min(1).max(20),
  documentNumber: z.string().min(1).max(40),
  birthDate: z.string(),
  sex: z.enum(['male', 'female']),
  email: z.string().email().optional(),
  phone: z.string().max(30).optional(),
  address: z.string().optional(),
  nationality: z.string().max(60).optional(),
  photoFileId: z.string().uuid().optional(),
  dominantSide: z.enum(['left', 'right', 'both']).optional(),
  baseHeightCm: z.string().optional(),
  baseWeightKg: z.string().optional(),
  guardians: z.array(guardianSchema).default([]),
  roster: z.object({
    divisionId: z.string().uuid(),
    jerseyNumber: z.number().int().min(0).max(999).optional(),
    positionId: z.string().uuid().optional(),
    joinedOn: z.string(),
    isBillingPrimary: z.boolean().optional(),
  }),
  allowOutOfCategory: z.boolean().optional(),
});

export const athletesRoutes: FastifyPluginAsync = async (app) => {
  app.get('/:clubId/athletes', { preHandler: [authenticate, clubContext, requirePermission('roster.read')] }, async (req) => {
    const ctx = req.ctx!;
    const q = paginationQuerySchema.extend({ divisionId: z.string().uuid().optional(), search: z.string().optional() }).parse(req.query);
    const where = [eq(rosterEntries.clubId, ctx.clubId)];
    if (q.divisionId) where.push(eq(rosterEntries.divisionId, q.divisionId));
    if (ctx.allowedDivisions) where.push(inArray(rosterEntries.divisionId, [...ctx.allowedDivisions]));
    const { limit, offset } = pageToOffset(q);
    const rows = await db.select({ entry: rosterEntries, athlete: athletes }).from(rosterEntries)
      .innerJoin(athletes, eq(rosterEntries.athleteId, athletes.id))
      .where(and(...where)).limit(limit).offset(offset);
    const ids = rows.map((r) => r.athlete.id);
    const injuryRows = ids.length
      ? await db.select({ athleteId: injuries.athleteId, status: injuries.status, injuryType: injuries.injuryType, customName: injuries.customName, catalogKey: injuries.catalogKey, occurredOn: injuries.occurredOn })
          .from(injuries)
          .where(and(eq(injuries.tenantId, ctx.tenantId), inArray(injuries.athleteId, ids), inArray(injuries.status, ['active', 'rehab'])))
          .orderBy(desc(injuries.occurredOn))
      : [];
    const injuryByAthlete = new Map<string, { status: string; label: string }>();
    for (const inj of injuryRows) {
      if (injuryByAthlete.has(inj.athleteId)) continue;
      injuryByAthlete.set(inj.athleteId, { status: inj.status, label: inj.customName || inj.injuryType || inj.catalogKey || 'Lesión' });
    }
    return rows.map((r) => ({ ...r.athlete, rosterEntry: r.entry, age: ageOn(r.athlete.birthDate), injuryStatus: injuryByAthlete.get(r.athlete.id)?.status ?? null, injuryLabel: injuryByAthlete.get(r.athlete.id)?.label ?? null }));
  });

  app.get('/:clubId/athletes/lookup', { preHandler: [authenticate, clubContext, requirePermission('roster.write')] }, async (req) => {
    const ctx = req.ctx!;
    const q = z.object({ documentType: z.string().optional(), documentNumber: z.string().optional(), email: z.string().optional() }).parse(req.query);
    let found;
    if (q.documentNumber) found = await db.query.athletes.findFirst({ where: and(eq(athletes.tenantId, ctx.tenantId), eq(athletes.documentType, q.documentType ?? ''), eq(athletes.documentNumber, q.documentNumber)) });
    else if (q.email) found = await db.query.athletes.findFirst({ where: and(eq(athletes.tenantId, ctx.tenantId), eq(athletes.email, q.email.toLowerCase())) });
    if (!found) return { exists: false };
    const entry = await db.query.rosterEntries.findFirst({ where: and(eq(rosterEntries.athleteId, found.id), eq(rosterEntries.clubId, ctx.clubId), isNull(rosterEntries.leftOn)) });
    return { exists: true, athleteId: found.id, inThisClub: !!entry };
  });

  app.post('/:clubId/athletes', { preHandler: [authenticate, clubContext, requireDivisionPermission('roster.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const body = createAthleteSchema.parse(req.body);
    const dup = await db.query.athletes.findFirst({ where: and(eq(athletes.tenantId, ctx.tenantId), eq(athletes.documentType, body.documentType), eq(athletes.documentNumber, body.documentNumber)) });
    if (dup) throw new AppError('ATHLETE_DOCUMENT_EXISTS', 409, 'Athlete document already exists', { athleteId: dup.id });
    const [div] = await db.select().from(divisions).where(and(eq(divisions.id, body.roster.divisionId), eq(divisions.clubId, ctx.clubId)));
    if (!div) throw new AppError('DIVISION_NOT_IN_CLUB', 422, 'Division not in club');
    const by = birthYear(body.birthDate);
    if (!body.allowOutOfCategory && div.birthYearFrom && by < div.birthYearFrom) throw new AppError('BIRTH_YEAR_OUT_OF_RANGE', 422, 'Birth year out of range');
    if (!body.allowOutOfCategory && div.birthYearTo && by > div.birthYearTo) throw new AppError('BIRTH_YEAR_OUT_OF_RANGE', 422, 'Birth year out of range');
    if (div.branch !== 'mixed' && div.branch !== body.sex) throw new AppError('SEX_BRANCH_MISMATCH', 422, 'Sex does not match branch');
    const isMinor = ageOn(body.birthDate) < 18;
    if (isMinor && body.guardians.length === 0) throw new AppError('GUARDIAN_REQUIRED', 422, 'Guardian required for a minor');
    const primaries = body.guardians.filter((g) => g.isPrimary).length;
    if (body.guardians.length > 0 && primaries !== 1) throw new AppError('GUARDIAN_PRIMARY_REQUIRED', 422, 'Exactly one primary guardian required');
    if (body.roster.jerseyNumber !== undefined) {
      const j = await db.query.rosterEntries.findFirst({ where: and(eq(rosterEntries.divisionId, body.roster.divisionId), eq(rosterEntries.jerseyNumber, body.roster.jerseyNumber), isNull(rosterEntries.leftOn)) });
      if (j) throw new AppError('JERSEY_NUMBER_TAKEN', 409, 'Jersey number already taken');
    }

    const result = await db.transaction(async (tx) => {
      const [athlete] = await tx.insert(athletes).values({
        tenantId: ctx.tenantId, firstName: body.firstName, lastName: body.lastName,
        documentType: body.documentType, documentNumber: body.documentNumber, birthDate: body.birthDate,
        sex: body.sex, email: body.email?.toLowerCase() ?? null, phone: body.phone ?? null,
        address: body.address ?? null, nationality: body.nationality ?? null, photoFileId: body.photoFileId ?? null,
        dominantSide: body.dominantSide ?? null, baseHeightCm: body.baseHeightCm ?? null, baseWeightKg: body.baseWeightKg ?? null,
      }).returning();
      if (body.guardians.length) await tx.insert(athleteGuardians).values(body.guardians.map((g) => ({ tenantId: ctx.tenantId, athleteId: athlete.id, ...g })));
      const existing = await tx.select({ id: rosterEntries.id }).from(rosterEntries).where(and(eq(rosterEntries.clubId, ctx.clubId), eq(rosterEntries.athleteId, athlete.id), isNull(rosterEntries.leftOn)));
      const isFirst = existing.length === 0;
      await tx.insert(rosterEntries).values({
        tenantId: ctx.tenantId, clubId: ctx.clubId, divisionId: body.roster.divisionId, athleteId: athlete.id,
        jerseyNumber: body.roster.jerseyNumber ?? null, positionId: body.roster.positionId ?? null,
        joinedOn: body.roster.joinedOn, isBillingPrimary: body.roster.isBillingPrimary ?? isFirst,
      });
      await audit({ tenantId: ctx.tenantId, clubId: ctx.clubId, actorType: 'user', actorUserId: req.authUser!.id, action: 'athlete.create', entityType: 'athlete', entityId: athlete.id, after: athlete, ip: req.ip }, tx);
      return athlete;
    });
    return reply.status(201).send(result);
  });

  app.get('/:clubId/athletes/:id', { preHandler: [authenticate, clubContext, requirePermission('roster.read')] }, async (req) => {
    const ctx = req.ctx!;
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const a = await db.query.athletes.findFirst({ where: and(eq(athletes.id, id), eq(athletes.tenantId, ctx.tenantId)) });
    if (!a) throw new AppError('NOT_FOUND', 404, 'Athlete not found');
    const entries = await db.select().from(rosterEntries).where(and(eq(rosterEntries.athleteId, id), eq(rosterEntries.clubId, ctx.clubId)));
    const guardians = await db.select().from(athleteGuardians).where(eq(athleteGuardians.athleteId, id));
    return { ...a, age: ageOn(a.birthDate), rosterEntries: entries, guardians };
  });

  app.patch('/:clubId/athletes/:id', { preHandler: [authenticate, clubContext, requirePermission('roster.write')] }, async (req) => {
    const ctx = req.ctx!;
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = createAthleteSchema.partial().extend({ status: z.enum(['active', 'inactive', 'transferred_out', 'retired']).optional() }).parse(req.body);
    const [updated] = await db.update(athletes).set({ ...body, updatedAt: new Date() }).where(and(eq(athletes.id, id), eq(athletes.tenantId, ctx.tenantId))).returning();
    if (!updated) throw new AppError('NOT_FOUND', 404, 'Athlete not found');
    return updated;
  });

  app.post('/:clubId/athletes/:id/roster', { preHandler: [authenticate, clubContext, requireDivisionPermission('roster.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ divisionId: z.string().uuid(), jerseyNumber: z.number().int().min(0).max(999).optional(), positionId: z.string().uuid().optional(), joinedOn: z.string(), isGuest: z.boolean().optional(), isBillingPrimary: z.boolean().optional(), allowOutOfCategory: z.boolean().optional() }).parse(req.body);
    const [athlete] = await db.select().from(athletes).where(and(eq(athletes.id, id), eq(athletes.tenantId, ctx.tenantId)));
    if (!athlete) throw new AppError('NOT_FOUND', 404, 'Athlete not found');
    const [div] = await db.select().from(divisions).where(and(eq(divisions.id, body.divisionId), eq(divisions.clubId, ctx.clubId)));
    if (!div) throw new AppError('DIVISION_NOT_IN_CLUB', 422, 'Division not in club');
    if (!div.isActive) throw new AppError('DIVISION_INACTIVE', 422, 'Division is inactive');
    const by = birthYear(athlete.birthDate);
    if (!body.allowOutOfCategory && div.birthYearFrom && by < div.birthYearFrom) throw new AppError('BIRTH_YEAR_OUT_OF_RANGE', 422, 'Birth year out of range');
    if (!body.allowOutOfCategory && div.birthYearTo && by > div.birthYearTo) throw new AppError('BIRTH_YEAR_OUT_OF_RANGE', 422, 'Birth year out of range');
    if (div.branch !== 'mixed' && div.branch !== athlete.sex) throw new AppError('SEX_BRANCH_MISMATCH', 422, 'Sex does not match branch');
    const dup = await db.query.rosterEntries.findFirst({ where: and(eq(rosterEntries.divisionId, body.divisionId), eq(rosterEntries.athleteId, id), isNull(rosterEntries.leftOn)) });
    if (dup) throw new AppError('ALREADY_IN_DIVISION', 409, 'Already in division');
    if (body.jerseyNumber !== undefined) {
      const j = await db.query.rosterEntries.findFirst({ where: and(eq(rosterEntries.divisionId, body.divisionId), eq(rosterEntries.jerseyNumber, body.jerseyNumber), isNull(rosterEntries.leftOn)) });
      if (j) throw new AppError('JERSEY_NUMBER_TAKEN', 409, 'Jersey number already taken');
    }
    const [created] = await db.insert(rosterEntries).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, divisionId: body.divisionId, athleteId: id, jerseyNumber: body.jerseyNumber ?? null, positionId: body.positionId ?? null, joinedOn: body.joinedOn, isGuest: body.isGuest ?? false, isBillingPrimary: body.isBillingPrimary ?? false }).returning();
    return reply.status(201).send(created);
  });

  app.patch('/:clubId/roster-entries/:rid', { preHandler: [authenticate, clubContext, requirePermission('roster.write')] }, async (req) => {
    const ctx = req.ctx!;
    const { rid } = z.object({ rid: z.string().uuid() }).parse(req.params);
    const body = z.object({ jerseyNumber: z.number().int().min(0).max(999).nullable().optional(), positionId: z.string().uuid().nullable().optional(), status: z.enum(['active', 'loaned', 'left']).optional(), leftOn: z.string().nullable().optional(), isBillingPrimary: z.boolean().optional() }).parse(req.body);
    const [updated] = await db.update(rosterEntries).set({ ...body, updatedAt: new Date() }).where(and(eq(rosterEntries.id, rid), eq(rosterEntries.clubId, ctx.clubId))).returning();
    if (!updated) throw new AppError('NOT_FOUND', 404, 'Roster entry not found');
    return updated;
  });

  app.get('/:clubId/athletes/:id/guardians', { preHandler: [authenticate, clubContext, requirePermission('roster.read')] }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    return db.select().from(athleteGuardians).where(eq(athleteGuardians.athleteId, id));
  });

  app.post('/:clubId/athletes/:id/guardians', { preHandler: [authenticate, clubContext, requirePermission('roster.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = guardianSchema.parse(req.body);
    const [created] = await db.insert(athleteGuardians).values({ tenantId: ctx.tenantId, athleteId: id, ...body }).returning();
    return reply.status(201).send(created);
  });
};
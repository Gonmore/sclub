import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { medicalProfiles, medicalConditions, injuries, treatments, medicalDocuments, anthropometrics, athletes } from '../../db/schema/index.js';
import { authenticate } from '../../plugins/auth.js';
import { clubContext, requireModule, requirePermission } from '../../plugins/tenant-context.js';
import { AppError } from '../../lib/errors.js';
import { audit } from '../../lib/audit.js';

export const medicalRoutes: FastifyPluginAsync = async (app) => {
  app.get('/:clubId/athletes/:aid/medical/profile', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('medical.read')] }, async (req) => {
    const ctx = req.ctx!;
    const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    const profile = await db.query.medicalProfiles.findFirst({ where: eq(medicalProfiles.athleteId, aid) });
    await audit({ tenantId: ctx.tenantId, clubId: ctx.clubId, actorType: 'user', actorUserId: req.authUser!.id, action: 'medical.profile.read', entityType: 'medical_profile', entityId: aid, ip: req.ip });
    return profile ?? null;
  });

  app.put('/:clubId/athletes/:aid/medical/profile', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('medical.write')] }, async (req) => {
    const ctx = req.ctx!;
    const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    const body = z.object({ bloodType: z.string().max(5).optional(), allergies: z.string().optional(), chronicConditions: z.string().optional(), currentMedications: z.string().optional(), surgeries: z.string().optional(), familyHistory: z.string().optional(), insuranceInfo: z.string().optional(), emergencyContact: z.string().optional(), notes: z.string().optional() }).parse(req.body);
    const [p] = await db.insert(medicalProfiles).values({ athleteId: aid, tenantId: ctx.tenantId, ...body, updatedBy: req.authUser!.id }).onConflictDoUpdate({ target: medicalProfiles.athleteId, set: { ...body, updatedBy: req.authUser!.id, updatedAt: new Date() } }).returning();
    return p;
  });

  app.get('/:clubId/athletes/:aid/medical/conditions', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('medical.read')] }, async (req) => {
    const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    return db.select().from(medicalConditions).where(eq(medicalConditions.athleteId, aid));
  });
  app.post('/:clubId/athletes/:aid/medical/conditions', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('medical.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    const body = z.object({ name: z.string().min(1), diagnosedOn: z.string(), resolvedOn: z.string().optional(), status: z.enum(['active', 'chronic', 'resolved']).optional(), notes: z.string().optional() }).parse(req.body);
    const [c] = await db.insert(medicalConditions).values({ tenantId: ctx.tenantId, athleteId: aid, ...body, resolvedOn: body.resolvedOn ?? null, status: body.status ?? 'active', recordedBy: req.authUser!.id }).returning();
    return reply.status(201).send(c);
  });

  app.get('/:clubId/athletes/:aid/medical/injuries', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('medical.read')] }, async (req) => {
    const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    return db.select().from(injuries).where(eq(injuries.athleteId, aid));
  });
  app.post('/:clubId/athletes/:aid/medical/injuries', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('medical.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    const body = z.object({ occurredOn: z.string(), context: z.enum(['match', 'training', 'other']), bodyPart: z.string().min(1), side: z.string().optional(), injuryType: z.string().min(1), diagnosis: z.string().optional(), severity: z.enum(['minor', 'moderate', 'severe']), estimatedDaysOut: z.number().int().optional(), expectedReturnOn: z.string().optional() }).parse(req.body);
    const [i] = await db.insert(injuries).values({ tenantId: ctx.tenantId, athleteId: aid, ...body, side: body.side ?? null, diagnosis: body.diagnosis ?? null, estimatedDaysOut: body.estimatedDaysOut ?? null, expectedReturnOn: body.expectedReturnOn ?? null, reportedBy: req.authUser!.id }).returning();
    return reply.status(201).send(i);
  });

  app.get('/:clubId/athletes/:aid/medical/documents', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('medical.read')] }, async (req) => {
    const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    return db.select().from(medicalDocuments).where(eq(medicalDocuments.athleteId, aid));
  });

  app.get('/:clubId/athletes/:aid/medical/anthropometrics', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('physical.write')] }, async (req) => {
    const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    return db.select().from(anthropometrics).where(eq(anthropometrics.athleteId, aid));
  });
  app.post('/:clubId/athletes/:aid/medical/anthropometrics', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('physical.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    const body = z.object({ measuredOn: z.string(), heightCm: z.string().optional(), weightKg: z.string().optional(), bodyFatPct: z.string().optional(), notes: z.string().optional() }).parse(req.body);
    const [a] = await db.insert(anthropometrics).values({ tenantId: ctx.tenantId, athleteId: aid, ...body, heightCm: body.heightCm ?? null, weightKg: body.weightKg ?? null, bodyFatPct: body.bodyFatPct ?? null, recordedBy: req.authUser!.id }).returning();
    return reply.status(201).send(a);
  });

  app.get('/:clubId/athletes/:aid/medical/summary', { preHandler: [authenticate, clubContext, requireModule('history')] }, async (req) => {
    const ctx = req.ctx!; const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    const [athlete] = await db.select().from(athletes).where(and(eq(athletes.id, aid), eq(athletes.tenantId, ctx.tenantId)));
    if (!athlete) throw new AppError('NOT_FOUND', 404, 'Athlete not found');
    const active = await db.select().from(injuries).where(and(eq(injuries.athleteId, aid), eq(injuries.status, 'active')));
    const rehab = await db.select().from(injuries).where(and(eq(injuries.athleteId, aid), eq(injuries.status, 'rehab')));
    const availability = active.length ? 'injured' : rehab.length ? 'rehab' : 'available';
    return { athleteId: aid, availability, activeInjuries: active.length, rehabInjuries: rehab.length };
  });
};
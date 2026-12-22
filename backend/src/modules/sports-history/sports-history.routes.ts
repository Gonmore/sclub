import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { matches, matchCallups, matchEvents, athleteMatchStats, seasonSnapshots, seasons, athletes, rosterEntries, disciplineEventTypes, disciplinePositions, disciplineFormations, disciplines, clubs, injuries } from '../../db/schema/index.js';
import { authenticate } from '../../plugins/auth.js';
import { clubContext, requireModule, requirePermission } from '../../plugins/tenant-context.js';
import { AppError } from '../../lib/errors.js';
import { audit } from '../../lib/audit.js';

export async function generateSeasonSnapshots(seasonId: string, userId?: string | null) {
  const [season] = await db.select().from(seasons).where(eq(seasons.id, seasonId));
  if (!season) throw new AppError('NOT_FOUND', 404, 'Season not found');
  const stats = await db.select().from(athleteMatchStats).where(eq(athleteMatchStats.seasonId, seasonId));
  let created = 0;
  for (const s of stats) {
    const ins = await db.insert(seasonSnapshots).values({ tenantId: season.tenantId, seasonId, subjectType: 'athlete', subjectId: s.athleteId, data: s, generatedBy: userId ?? null }).onConflictDoNothing().returning({ id: seasonSnapshots.id });
    if (ins.length) created++;
  }
  return { created };
}

export const sportsHistoryRoutes: FastifyPluginAsync = async (app) => {
  app.get('/:clubId/matches/:id/sheet', { preHandler: [authenticate, clubContext, requireModule('history')] }, async (req) => {
    const ctx = req.ctx!;
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const [m] = await db.select().from(matches).where(and(eq(matches.id, id), eq(matches.clubId, ctx.clubId)));
    if (!m) throw new AppError('NOT_FOUND', 404, 'Match not found');
    const rawCallups = await db.select().from(matchCallups).where(eq(matchCallups.matchId, id));
    const athleteIds = [...new Set(rawCallups.map((c) => c.athleteId))];
    const athleteRows = athleteIds.length ? await db.select({ id: athletes.id, status: athletes.status, firstName: athletes.firstName, lastName: athletes.lastName, avatarUrl: athletes.avatarUrl }).from(athletes).where(and(inArray(athletes.id, athleteIds), eq(athletes.tenantId, ctx.tenantId))) : [];
    const rosterRows = athleteIds.length ? await db.select({ athleteId: rosterEntries.athleteId, jerseyNumber: rosterEntries.jerseyNumber }).from(rosterEntries).where(and(inArray(rosterEntries.athleteId, athleteIds), eq(rosterEntries.clubId, ctx.clubId), eq(rosterEntries.divisionId, m.divisionId), isNull(rosterEntries.leftOn))) : [];
    const rosterByAthlete = new Map(rosterRows.map((r) => [r.athleteId, r.jerseyNumber]));
    const byId = new Map(athleteRows.map((r) => [r.id, r]));
    const inactiveIds = new Set(athleteRows.filter((r) => r.status === 'inactive').map((r) => r.id));
    const callups = rawCallups.filter((c) => !inactiveIds.has(c.athleteId)).map((c) => {
      const a = byId.get(c.athleteId);
      return { ...c, jerseyNumber: c.jerseyNumber ?? rosterByAthlete.get(c.athleteId) ?? null, athleteStatus: a?.status ?? null, firstName: a?.firstName ?? '', lastName: a?.lastName ?? '', avatarUrl: a?.avatarUrl ?? null };
    });
    const events = await db.select().from(matchEvents).where(and(eq(matchEvents.matchId, id), isNull(matchEvents.deletedAt)));
    const stats = await db.select().from(athleteMatchStats).where(eq(athleteMatchStats.matchId, id));
    const [club] = await db.select().from(clubs).where(eq(clubs.id, m.clubId));
    const disc = club ? await db.query.disciplines.findFirst({ where: eq(disciplines.id, club.disciplineId) }) : null;
    const positions = disc ? await db.select().from(disciplinePositions).where(eq(disciplinePositions.disciplineId, disc.id)) : [];
    const eventTypes = disc ? await db.select().from(disciplineEventTypes).where(and(eq(disciplineEventTypes.disciplineId, disc.id), eq(disciplineEventTypes.isActive, true))) : [];
    const formations = disc ? await db.select().from(disciplineFormations).where(eq(disciplineFormations.disciplineId, disc.id)) : [];
    const { competitionTeams: competitionTeamsTable, opponents } = await import('../../db/schema/index.js');
    const teams = await db.select().from(competitionTeamsTable).where(eq(competitionTeamsTable.competitionId, m.competitionId));
    const oppIds = teams.map((t) => t.opponentId).filter(Boolean) as string[];
    const oppRows = oppIds.length ? await db.select().from(opponents).where(inArray(opponents.id, oppIds as any)) : [];
    const oppMap = new Map(oppRows.map((o) => [o.id, o.name]));
    const teamName = (id: string | null) => { const t = teams.find((x) => x.id === id); if (!t) return ''; return t.isOwnClub ? (club?.name ?? 'Mi club') : (t.opponentId ? (oppMap.get(t.opponentId) ?? 'Rival') : 'Rival'); };
    const match = { ...m, homeName: teamName(m.homeTeamId), awayName: teamName(m.awayTeamId) };
    const clubInfo = club ? { id: club.id, name: club.name, shortName: club.shortName, primaryColor: club.primaryColor, secondaryColor: club.secondaryColor, logoFileId: club.logoFileId } : null;
    return { match, club: clubInfo, discipline: disc ? { ...disc, positions, eventTypes, formations } : null, callups, events, stats };
  });

  app.put('/:clubId/matches/:id/callups', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('match.events.write')] }, async (req) => {
    const ctx = req.ctx!;
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ athletes: z.array(z.object({ athleteId: z.string().uuid(), jerseyNumber: z.number().int().min(0).max(999).optional(), positionId: z.string().uuid().optional(), isGuest: z.boolean().optional(), isStarter: z.boolean().optional(), slotIndex: z.number().int().min(0).max(30).optional() })) }).parse(req.body);
    const [m] = await db.select().from(matches).where(and(eq(matches.id, id), eq(matches.clubId, ctx.clubId)));
    if (!m) throw new AppError('NOT_FOUND', 404, 'Match not found');
    if (m.status === 'finished') throw new AppError('MATCH_LOCKED', 409, 'Match locked');
    const [club] = await db.select().from(clubs).where(eq(clubs.id, m.clubId));
    const disc = await db.query.disciplines.findFirst({ where: eq((await import('../../db/schema/index.js')).disciplines.id, club.disciplineId) });
    if (body.athletes.length > (disc?.maxCallups ?? 99)) throw new AppError('MAX_CALLUPS_EXCEEDED', 422, 'Max callups exceeded');
    const ids = body.athletes.map((a) => a.athleteId);
    if (new Set(ids).size !== ids.length) throw new AppError('VALIDATION_ERROR', 422, 'Duplicate athletes');
    if (ids.length) {
      const rows = await db.select({ id: athletes.id, status: athletes.status }).from(athletes).where(and(inArray(athletes.id, ids), eq(athletes.tenantId, ctx.tenantId)));
      if (rows.length !== ids.length) throw new AppError('ATHLETE_NOT_FOUND', 422, 'Athlete not found');
      const inactive = rows.filter((r) => r.status === 'inactive');
      if (inactive.length) throw new AppError('ATHLETE_INACTIVE', 422, 'Cannot call up inactive athletes', { athleteIds: inactive.map((r) => r.id) });
      const injRows = await db.select({ athleteId: injuries.athleteId }).from(injuries).where(and(eq(injuries.tenantId, ctx.tenantId), inArray(injuries.athleteId, ids), eq(injuries.status, 'active')));
      if (injRows.length) throw new AppError('ATHLETE_INJURED', 422, 'Cannot call up injured athletes', { athleteIds: injRows.map((r) => r.athleteId) });
    }
    return db.transaction(async (tx) => {
      await tx.delete(matchCallups).where(eq(matchCallups.matchId, id));
      const rows = body.athletes.length ? await tx.insert(matchCallups).values(body.athletes.map((a) => ({ tenantId: ctx.tenantId, matchId: id, athleteId: a.athleteId, jerseyNumber: a.jerseyNumber ?? null, positionId: a.positionId ?? null, isGuest: a.isGuest ?? false, isStarter: a.isStarter ?? false, slotIndex: a.isStarter ? (a.slotIndex ?? null) : null }))).returning() : [];
      return { callups: rows, warnings: [] };
    });
  });

  app.post('/:clubId/matches/:id/events', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('match.events.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ id: z.string().uuid(), eventTypeId: z.string().uuid(), period: z.string().max(10), minute: z.number().int().min(0).optional(), addedMinute: z.number().int().min(0).optional(), teamSide: z.enum(['own', 'opponent']), athleteId: z.string().uuid().optional(), relatedAthleteId: z.string().uuid().optional(), notes: z.string().max(255).optional() }).parse(req.body);
    const [m] = await db.select().from(matches).where(and(eq(matches.id, id), eq(matches.clubId, ctx.clubId)));
    if (!m) throw new AppError('NOT_FOUND', 404, 'Match not found');
    if (m.status === 'finished') throw new AppError('MATCH_LOCKED', 409, 'Match locked');
    let minute = body.minute;
    if (minute == null) {
      if (!m.clockStartedAt) throw new AppError('CLOCK_NOT_RUNNING', 422, 'Clock not running; minute required');
      minute = Math.floor((Date.now() - m.clockStartedAt.getTime()) / 60000);
    }
    const [et] = await db.select().from(disciplineEventTypes).where(eq(disciplineEventTypes.id, body.eventTypeId));
    if (!et || !et.isActive) throw new AppError('VALIDATION_ERROR', 422, 'Invalid event type');
    if (body.teamSide === 'opponent' && (body.athleteId || body.relatedAthleteId)) throw new AppError('VALIDATION_ERROR', 422, 'Opponent events cannot reference athletes');
    if (body.teamSide === 'own') {
      const ids = [body.athleteId, body.relatedAthleteId].filter((v): v is string => !!v);
      for (const aid of ids) {
        const [callup] = await db.select({ id: matchCallups.id }).from(matchCallups).where(and(eq(matchCallups.matchId, id), eq(matchCallups.athleteId, aid)));
        if (!callup) throw new AppError('ATHLETE_NOT_CALLED_UP', 422, 'Athlete not called up');
      }
    }
    const [ev] = await db.insert(matchEvents).values({ id: body.id, tenantId: ctx.tenantId, matchId: id, eventTypeId: body.eventTypeId, period: body.period, minute, addedMinute: body.addedMinute ?? null, teamSide: body.teamSide, athleteId: body.athleteId ?? null, relatedAthleteId: body.relatedAthleteId ?? null, notes: body.notes ?? null, createdBy: req.authUser!.id }).returning();
    return reply.status(201).send(ev);
  });

  app.delete('/:clubId/matches/:id/events/:eid', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('match.events.write')] }, async (req) => {
    const ctx = req.ctx!;
    const { id, eid } = z.object({ id: z.string().uuid(), eid: z.string().uuid() }).parse(req.params);
    const [m] = await db.select().from(matches).where(and(eq(matches.id, id), eq(matches.clubId, ctx.clubId)));
    if (!m) throw new AppError('NOT_FOUND', 404, 'Match not found');
    if (m.status === 'finished') throw new AppError('MATCH_LOCKED', 409, 'Match locked');
    await db.update(matchEvents).set({ deletedAt: new Date() }).where(and(eq(matchEvents.id, eid), eq(matchEvents.matchId, id)));
    return { ok: true };
  });

  app.get('/:clubId/athletes/:aid/history', { preHandler: [authenticate, clubContext, requireModule('history')] }, async (req) => {
    const ctx = req.ctx!;
    const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    const stats = await db.select().from(athleteMatchStats).where(and(eq(athleteMatchStats.athleteId, aid), eq(athleteMatchStats.tenantId, ctx.tenantId)));
    return stats;
  });

  app.post('/:clubId/matches/:mid/clock', { preHandler: [authenticate, clubContext, requirePermission('match.events.write')] }, async (req) => {
    const ctx = req.ctx!;
    const { mid } = z.object({ mid: z.string().uuid() }).parse(req.params);
    const body = z.object({ action: z.enum(['start', 'pause', 'reset']) }).parse(req.body);
    const [m] = await db.select().from(matches).where(and(eq(matches.id, mid), eq(matches.clubId, ctx.clubId)));
    if (!m) throw new AppError('NOT_FOUND', 404, 'Match not found');
    const set: any = { updatedAt: new Date() };
    if (body.action === 'start') { set.clockStartedAt = new Date(); set.status = 'live'; }
    if (body.action === 'reset') set.clockStartedAt = null;
    const [u] = await db.update(matches).set(set).where(eq(matches.id, mid)).returning();
    return u;
  });

  app.post('/:clubId/seasons/:sid/snapshots', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('competition.write')] }, async (req) => {
    const ctx = req.ctx!;
    const { sid } = z.object({ sid: z.string().uuid() }).parse(req.params);
    return generateSeasonSnapshots(sid, req.authUser!.id);
  });
};
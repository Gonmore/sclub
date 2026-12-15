import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { seasons, opponents, competitions, competitionStages, competitionTeams, stageTeamGroups, matches, divisions, clubs } from '../../db/schema/index.js';
import { authenticate } from '../../plugins/auth.js';
import { clubContext, requireDivisionPermission, requirePermission } from '../../plugins/tenant-context.js';
import { AppError } from '../../lib/errors.js';
import { audit } from '../../lib/audit.js';
import { roundRobin, doubleRoundRobin, computeStandings, bracketRounds } from './lib/competitions.js';

async function assertSeasonOpen(seasonId: string) {
  const [s] = await db.select().from(seasons).where(eq(seasons.id, seasonId));
  if (!s) throw new AppError('NOT_FOUND', 404, 'Season not found');
  if (s.status === 'closed') throw new AppError('MATCH_LOCKED', 409, 'Season is closed');
  return s;
}

async function teamNames(clubId: string, competitionId: string): Promise<Map<string, string>> {
  const teams = await db.select().from(competitionTeams).where(eq(competitionTeams.competitionId, competitionId));
  const [club] = await db.select().from(clubs).where(eq(clubs.id, clubId));
  const opps = await db.select().from(opponents).where(eq(opponents.clubId, clubId));
  const oppMap = new Map(opps.map((o) => [o.id, o.name]));
  const m = new Map<string, string>();
  for (const t of teams) m.set(t.id, t.isOwnClub ? club?.name ?? 'Propio' : (t.opponentId ? oppMap.get(t.opponentId) ?? '—' : '—'));
  return m;
}

const seasonSchema = z.object({ name: z.string().min(1).max(60), startsOn: z.string(), endsOn: z.string() });
const opponentSchema = z.object({ name: z.string().min(1).max(120), shortName: z.string().max(30).optional(), city: z.string().max(80).optional(), logoFileId: z.string().uuid().nullable().optional() });
const competitionSchema = z.object({
  seasonId: z.string().uuid(), divisionId: z.string().uuid(), name: z.string().min(1).max(120),
  organizer: z.string().max(120).optional(), format: z.enum(['league', 'knockout', 'league_knockout', 'groups_knockout', 'friendly']),
  legs: z.union([z.literal(1), z.literal(2)]).default(1),
  pointsWin: z.number().int().default(3), pointsDraw: z.number().int().default(1), pointsLoss: z.number().int().default(0),
  tiebreakers: z.array(z.string()).default(['points', 'goal_diff', 'goals_for', 'head_to_head']),
  opponentIds: z.array(z.string().uuid()).default([]),
  groups: z.object({ count: z.number().int().min(1), advancePerGroup: z.number().int().min(1) }).optional(),
  knockoutTeams: z.union([z.literal(2), z.literal(4), z.literal(8), z.literal(16)]).optional(),
  teamCount: z.number().int().optional(),
  groupCount: z.number().int().optional(),
  prizes: z.array(z.object({ position: z.number().int(), sporting: z.string().nullable().optional(), economic: z.string().nullable().optional() })).optional(),
  relegations: z.object({ directTo: z.number().int(), indirectTo: z.number().int().nullable().optional() }).optional(),
  qualifiers: z.number().int().optional(),
  status: z.enum(['planned', 'in_progress', 'finished']).optional(),
  bracketPairs: z.array(z.object({ round: z.string(), pairs: z.array(z.tuple([z.string(), z.string()])) })).optional(),
});

export const competitionsRoutes: FastifyPluginAsync = async (app) => {
  // Seasons
  app.get('/:clubId/seasons', { preHandler: [authenticate, clubContext, requirePermission('competition.read')] }, async (req) => {
    return db.select().from(seasons).where(eq(seasons.clubId, req.ctx!.clubId));
  });
  app.post('/:clubId/seasons', { preHandler: [authenticate, clubContext, requirePermission('competition.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const body = seasonSchema.parse(req.body);
    const name = body.name.trim();
    if (body.endsOn < body.startsOn) throw new AppError('VALIDATION_ERROR', 400, 'Invalid dates');
    const dup = await db.query.seasons.findFirst({ where: and(eq(seasons.clubId, ctx.clubId), eq(seasons.name, name)) });
    if (dup) throw new AppError('SEASON_EXISTS', 409, 'Season already exists', { seasonId: dup.id, name: dup.name });
    const [created] = await db.insert(seasons).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, ...body, name }).returning();
    return reply.status(201).send(created);
  });
  app.patch('/:clubId/seasons/:id', { preHandler: [authenticate, clubContext, requirePermission('competition.write')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = seasonSchema.partial().extend({ status: z.enum(['planned', 'active', 'closed']).optional() }).parse(req.body);
    const patch: any = { ...body };
    if (body.name !== undefined) {
      patch.name = body.name.trim();
      const dup = await db.query.seasons.findFirst({ where: and(eq(seasons.clubId, ctx.clubId), eq(seasons.name, patch.name)) });
      if (dup && dup.id !== id) throw new AppError('SEASON_EXISTS', 409, 'Season already exists', { seasonId: dup.id, name: dup.name });
    }
    if (body.startsOn && body.endsOn && body.endsOn < body.startsOn) throw new AppError('VALIDATION_ERROR', 400, 'Invalid dates');
    if (body.status === 'closed') {
      const open = await db.select({ total: sql<number>`count(*)::int` }).from(matches).where(and(eq(matches.seasonId, id), inArray(matches.status, ['scheduled', 'live'])));
      if ((open[0]?.total ?? 0) > 0) throw new AppError('SEASON_HAS_OPEN_MATCHES', 409, 'Season has open matches', { count: open[0]?.total ?? 0 });
      patch.closedAt = new Date(); patch.closedBy = req.authUser!.id;
    }
    if (body.status && body.status !== 'closed') { patch.closedAt = null; patch.closedBy = null; }
    const [u] = await db.update(seasons).set({ ...patch, updatedAt: new Date() }).where(and(eq(seasons.id, id), eq(seasons.clubId, ctx.clubId))).returning();
    if (!u) throw new AppError('NOT_FOUND', 404, 'Season not found');
    if (body.status === 'closed') {
      const { generateSeasonSnapshots } = await import('../sports-history/sports-history.routes.js');
      await generateSeasonSnapshots(id, req.authUser!.id);
    }
    return u;
  });
  app.post('/:clubId/seasons/:id/activate', { preHandler: [authenticate, clubContext, requirePermission('competition.write')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const [u] = await db.update(seasons).set({ status: 'active', updatedAt: new Date() }).where(and(eq(seasons.id, id), eq(seasons.clubId, ctx.clubId))).returning();
    if (!u) throw new AppError('NOT_FOUND', 404, 'Season not found');
    return u;
  });
  app.post('/:clubId/seasons/:id/close', { preHandler: [authenticate, clubContext, requirePermission('competition.write')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const open = await db.select({ total: sql<number>`count(*)::int` }).from(matches).where(and(eq(matches.seasonId, id), inArray(matches.status, ['scheduled', 'live'])));
    if ((open[0]?.total ?? 0) > 0) throw new AppError('SEASON_HAS_OPEN_MATCHES', 409, 'Season has open matches', { count: open[0]?.total ?? 0 });
    const [u] = await db.update(seasons).set({ status: 'closed', closedAt: new Date(), closedBy: req.authUser!.id, updatedAt: new Date() }).where(and(eq(seasons.id, id), eq(seasons.clubId, ctx.clubId))).returning();
    if (!u) throw new AppError('NOT_FOUND', 404, 'Season not found');
    const { generateSeasonSnapshots } = await import('../sports-history/sports-history.routes.js');
    await generateSeasonSnapshots(id, req.authUser!.id);
    return u;
  });

  // Opponents
  app.get('/:clubId/opponents', { preHandler: [authenticate, clubContext, requirePermission('competition.read')] }, async (req) => {
    return db.select().from(opponents).where(eq(opponents.clubId, req.ctx!.clubId));
  });
  app.post('/:clubId/opponents', { preHandler: [authenticate, clubContext, requirePermission('competition.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const body = opponentSchema.parse(req.body);
    const dup = await db.query.opponents.findFirst({ where: and(eq(opponents.clubId, ctx.clubId), eq(opponents.name, body.name)) });
    if (dup) throw new AppError('OPPONENT_EXISTS', 409, 'Opponent already exists');
    const [created] = await db.insert(opponents).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, ...body }).returning();
    return reply.status(201).send(created);
  });
  app.patch('/:clubId/opponents/:id', { preHandler: [authenticate, clubContext, requirePermission('competition.write')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = opponentSchema.partial().parse(req.body);
    const [u] = await db.update(opponents).set({ ...body, updatedAt: new Date() }).where(and(eq(opponents.id, id), eq(opponents.clubId, ctx.clubId))).returning();
    if (!u) throw new AppError('NOT_FOUND', 404, 'Opponent not found');
    return u;
  });
  app.delete('/:clubId/opponents/:id', { preHandler: [authenticate, clubContext, requirePermission('competition.write')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const [u] = await db.update(opponents).set({ isActive: false, updatedAt: new Date() }).where(and(eq(opponents.id, id), eq(opponents.clubId, ctx.clubId))).returning();
    if (!u) throw new AppError('NOT_FOUND', 404, 'Opponent not found');
    return { deactivated: true };
  });

  // Competitions
  app.get('/:clubId/competitions/:id', { preHandler: [authenticate, clubContext, requirePermission('competition.read')] }, async (req) => {
    const ctx = req.ctx!;
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const [competition] = await db.select().from(competitions).where(and(eq(competitions.id, id), eq(competitions.clubId, ctx.clubId)));
    if (!competition) throw new AppError('NOT_FOUND', 404, 'Competition not found');
    const stages = await db.select().from(competitionStages).where(eq(competitionStages.competitionId, id));
    const teams = await db.select().from(competitionTeams).where(eq(competitionTeams.competitionId, id));
    const names = await teamNames(ctx.clubId, id);
    const oppIds = teams.map((t) => t.opponentId).filter(Boolean) as string[];
    const oppRows = oppIds.length ? await db.select().from(opponents).where(inArray(opponents.id, oppIds as any)) : [];
    const oppMap = new Map(oppRows.map((o) => [o.id, o]));
    return { competition, stages, teams: teams.map((t) => {
      const o = t.opponentId ? oppMap.get(t.opponentId) : null;
      return { ...t, name: names.get(t.id) ?? t.id, logoFileId: o?.logoFileId ?? null, opponentLogoFileId: o?.logoFileId ?? null, shortName: o?.shortName ?? null };
    }) };
  });

  app.post('/:clubId/competitions/:id/rivals', { preHandler: [authenticate, clubContext, requirePermission('competition.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ opponentId: z.string().uuid() }).parse(req.body);
    const [comp] = await db.select().from(competitions).where(and(eq(competitions.id, id), eq(competitions.clubId, ctx.clubId)));
    if (!comp) throw new AppError('NOT_FOUND', 404, 'Competition not found');
    const dup = await db.query.competitionTeams.findFirst({ where: and(eq(competitionTeams.competitionId, id), eq(competitionTeams.opponentId, body.opponentId)) });
    if (dup) throw new AppError('RIVAL_ALREADY_ADDED', 409, 'Rival already added');
    const [t] = await db.insert(competitionTeams).values({ competitionId: id, opponentId: body.opponentId, status: 'active', source: 'manual' }).returning();
    return reply.status(201).send(t);
  });

  app.post('/:clubId/competitions/:id/rivals/copy', { preHandler: [authenticate, clubContext, requirePermission('competition.write')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ fromCompetitionId: z.string().uuid() }).parse(req.body);
    const [comp] = await db.select().from(competitions).where(and(eq(competitions.id, id), eq(competitions.clubId, ctx.clubId)));
    if (!comp) throw new AppError('NOT_FOUND', 404, 'Competition not found');
    const source = await db.select().from(competitionTeams).where(eq(competitionTeams.competitionId, body.fromCompetitionId));
    const existing = await db.select().from(competitionTeams).where(eq(competitionTeams.competitionId, id));
    const have = new Set(existing.map((t) => t.opponentId).filter(Boolean));
    let copied = 0;
    for (const t of source) {
      if (t.isOwnClub || !t.opponentId || have.has(t.opponentId)) continue;
      await db.insert(competitionTeams).values({ competitionId: id, opponentId: t.opponentId, status: 'active', source: 'copied', carriedFromId: t.id });
      copied++;
    }
    return { copied };
  });

  app.post('/:clubId/competitions/:id/rivals/:teamId/relegate', { preHandler: [authenticate, clubContext, requirePermission('competition.write')] }, async (req) => {
    const ctx = req.ctx!; const { id, teamId } = z.object({ id: z.string().uuid(), teamId: z.string().uuid() }).parse(req.params);
    const [t] = await db.update(competitionTeams).set({ status: 'relegated' }).where(and(eq(competitionTeams.id, teamId), eq(competitionTeams.competitionId, id))).returning();
    if (!t) throw new AppError('NOT_FOUND', 404, 'Team not found');
    return t;
  });

  app.post('/:clubId/competitions/:id/rivals/promote', { preHandler: [authenticate, clubContext, requirePermission('competition.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ opponentId: z.string().uuid() }).parse(req.body);
    const [t] = await db.insert(competitionTeams).values({ competitionId: id, opponentId: body.opponentId, status: 'promoted', source: 'promoted' }).returning();
    return reply.status(201).send(t);
  });

  app.post('/:clubId/competitions/:id/matchdays/:md/status', { preHandler: [authenticate, clubContext, requirePermission('competition.write')] }, async (req) => {
    const ctx = req.ctx!;
    const { id, md } = z.object({ id: z.string().uuid(), md: z.coerce.number().int() }).parse(req.params);
    const body = z.object({ status: z.enum(['completed', 'in_progress', 'pending']) }).parse(req.body);
    const target = body.status === 'completed' ? 'finished' : body.status === 'in_progress' ? 'live' : 'scheduled';
    const rows = await db.select().from(matches).where(and(eq(matches.competitionId, id), eq(matches.clubId, ctx.clubId), eq(matches.matchday, md)));
    const teamIds = new Set(rows.flatMap((m) => [m.homeTeamId, m.awayTeamId]));
    if (body.status === 'in_progress') {
      const table = await db.select().from(competitionTeams).where(eq(competitionTeams.competitionId, id));
      const missing = table.filter((t) => teamIds.has(t.id) && t.prevPosition == null);
      if (missing.length) {
        const ids = table.map((t) => t.id);
        const ms = await db.select().from(matches).where(and(eq(matches.competitionId, id), eq(matches.status, 'finished')));
        const [comp] = await db.select().from(competitions).where(eq(competitions.id, id));
        const standings = computeStandings(ids, ms.map((m) => ({ homeTeamId: m.homeTeamId, awayTeamId: m.awayTeamId, homeScore: m.homeScore ?? 0, awayScore: m.awayScore ?? 0, status: m.status })), { pointsWin: comp.pointsWin, pointsDraw: comp.pointsDraw, pointsLoss: comp.pointsLoss, tiebreakers: comp.tiebreakers });
        for (let i = 0; i < standings.length; i++) {
          const tid = standings[i].teamId;
          if (teamIds.has(tid)) await db.update(competitionTeams).set({ prevPosition: i + 1 }).where(eq(competitionTeams.id, tid));
        }
      }
    } else if (body.status === 'pending') {
      for (const tid of teamIds) await db.update(competitionTeams).set({ prevPosition: null }).where(eq(competitionTeams.id, tid));
    }
    await db.update(matches).set({ status: target, updatedAt: new Date() }).where(and(eq(matches.competitionId, id), eq(matches.clubId, ctx.clubId), eq(matches.matchday, md)));
    return { ok: true, matchday: md, status: body.status };
  });

  app.get('/:clubId/competitions', { preHandler: [authenticate, clubContext, requirePermission('competition.read')] }, async (req) => {
    const ctx = req.ctx!;
    const q = z.object({ seasonId: z.string().uuid().optional(), divisionId: z.string().uuid().optional() }).parse(req.query);
    const where = [eq(competitions.clubId, ctx.clubId)];
    if (q.seasonId) where.push(eq(competitions.seasonId, q.seasonId));
    if (q.divisionId) where.push(eq(competitions.divisionId, q.divisionId));
    return db.select().from(competitions).where(and(...where));
  });
  app.post('/:clubId/competitions', { preHandler: [authenticate, clubContext, requireDivisionPermission('competition.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const body = competitionSchema.parse(req.body);
    const [season] = await db.select().from(seasons).where(and(eq(seasons.id, body.seasonId), eq(seasons.clubId, ctx.clubId)));
    if (!season) throw new AppError('NOT_FOUND', 404, 'Season not found');
    if (season.status === 'closed') throw new AppError('SEASON_CLOSED', 409, 'Season is closed');
    const [div] = await db.select().from(divisions).where(and(eq(divisions.id, body.divisionId), eq(divisions.clubId, ctx.clubId)));
    if (!div) throw new AppError('DIVISION_NOT_IN_CLUB', 422, 'Division not in club');
    const totalTeams = body.opponentIds.length + 1;
    const minTeams = body.format === 'knockout' ? (body.knockoutTeams ?? 2) : body.format === 'friendly' ? 1 : 2;
    if (totalTeams < minTeams) throw new AppError('NOT_ENOUGH_TEAMS', 422, 'Not enough teams');
    const result = await db.transaction(async (tx) => {
      const [comp] = await tx.insert(competitions).values({
        tenantId: ctx.tenantId, clubId: ctx.clubId, seasonId: body.seasonId, divisionId: body.divisionId,
        name: body.name, organizer: body.organizer ?? null, format: body.format,
        pointsWin: body.pointsWin, pointsDraw: body.pointsDraw, pointsLoss: body.pointsLoss, tiebreakers: body.tiebreakers,
        teamCount: body.teamCount ?? null, groupCount: body.groupCount ?? null, status: body.status ?? 'planned',
        prizes: (body.prizes ?? []).map((p) => ({ position: p.position, sporting: p.sporting ?? null, economic: p.economic ?? null })),
        relegations: body.relegations ? { directTo: body.relegations.directTo, indirectTo: body.relegations.indirectTo ?? null } : null,
        qualifiers: body.qualifiers ?? null, bracketPairs: body.bracketPairs ?? [],
      }).returning();
      const stages: any[] = [];
      if (body.format === 'league' || body.format === 'friendly' || body.format === 'league_knockout' || body.format === 'groups_knockout') {
        const [s] = await tx.insert(competitionStages).values({ competitionId: comp.id, name: body.format === 'groups_knockout' ? 'Grupos' : 'Liga', type: body.format === 'groups_knockout' ? 'group' : 'league', sequence: 1, legs: body.legs, advanceCount: body.groups?.advancePerGroup ?? null }).returning();
        stages.push(s);
      }
      if (body.format === 'knockout' || body.format === 'league_knockout' || body.format === 'groups_knockout') {
        const [s] = await tx.insert(competitionStages).values({ competitionId: comp.id, name: 'Copa', type: 'knockout', sequence: stages.length + 1, legs: body.legs }).returning();
        stages.push(s);
      }
      const teamIds: string[] = [];
      const [own] = await tx.insert(competitionTeams).values({ competitionId: comp.id, isOwnClub: true }).returning();
      teamIds.push(own.id);
      for (const oid of body.opponentIds) {
        const [t] = await tx.insert(competitionTeams).values({ competitionId: comp.id, isOwnClub: false, opponentId: oid }).returning();
        teamIds.push(t.id);
      }
      for (const s of stages) {
        const groupCount = s.type === 'group' && body.groups ? body.groups.count : 0;
        for (let i = 0; i < teamIds.length; i++) {
          const groupName = groupCount > 0 ? String.fromCharCode(65 + (i % groupCount)) : null;
          await tx.insert(stageTeamGroups).values({ stageId: s.id, teamId: teamIds[i], groupName });
        }
      }
      return { competition: comp, stages, teams: teamIds };
    });
    return reply.status(201).send(result);
  });

  app.patch('/:clubId/competitions/:id', { preHandler: [authenticate, clubContext, requirePermission('competition.write')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({
      name: z.string().min(1).max(120).optional(),
      organizer: z.string().max(120).nullable().optional(),
      status: z.enum(['planned', 'in_progress', 'finished']).optional(),
      pointsWin: z.number().int().optional(), pointsDraw: z.number().int().optional(), pointsLoss: z.number().int().optional(),
      tiebreakers: z.array(z.string()).optional(),
      prizes: z.array(z.object({ position: z.number().int(), sporting: z.string().nullable().optional(), economic: z.string().nullable().optional() })).optional(),
      relegations: z.object({ directTo: z.number().int(), indirectTo: z.number().int().nullable().optional() }).nullable().optional(),
      qualifiers: z.number().int().nullable().optional(),
    }).parse(req.body);
    const [comp] = await db.select().from(competitions).where(and(eq(competitions.id, id), eq(competitions.clubId, ctx.clubId)));
    if (!comp) throw new AppError('NOT_FOUND', 404, 'Competition not found');
    if (!ctx.isTenantAdmin && !ctx.isClubAdmin) {
      if (!ctx.perms.get('*')?.has('competition.write') && !ctx.perms.get(comp.divisionId)?.has('competition.write')) throw new AppError('FORBIDDEN', 403, 'Missing permission: competition.write in division');
    }
    const patch: any = { ...body };
    if (body.name !== undefined) patch.name = body.name.trim();
    if (body.prizes) patch.prizes = body.prizes.map((p) => ({ position: p.position, sporting: p.sporting ?? null, economic: p.economic ?? null }));
    if (body.relegations === null || body.relegations !== undefined) patch.relegations = body.relegations ? { directTo: body.relegations.directTo, indirectTo: body.relegations.indirectTo ?? null } : null;
    const [u] = await db.update(competitions).set({ ...patch, updatedAt: new Date() }).where(and(eq(competitions.id, id), eq(competitions.clubId, ctx.clubId))).returning();
    if (!u) throw new AppError('NOT_FOUND', 404, 'Competition not found');
    return u;
  });

  // Fixtures
  app.post('/:clubId/competitions/:id/fixtures/generate', { preHandler: [authenticate, clubContext, requirePermission('competition.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ stageId: z.string().uuid(), startDate: z.string(), intervalDays: z.number().int().min(0).default(7), defaultTime: z.string().optional(), replace: z.boolean().optional() }).parse(req.body);
    const [comp] = await db.select().from(competitions).where(and(eq(competitions.id, id), eq(competitions.clubId, ctx.clubId)));
    if (!comp) throw new AppError('NOT_FOUND', 404, 'Competition not found');
    const [stage] = await db.select().from(competitionStages).where(and(eq(competitionStages.id, body.stageId), eq(competitionStages.competitionId, id)));
    if (!stage) throw new AppError('NOT_FOUND', 404, 'Stage not found');
    const existing = await db.select({ id: matches.id }).from(matches).where(eq(matches.stageId, stage.id));
    const finished = await db.select({ id: matches.id }).from(matches).where(and(eq(matches.stageId, stage.id), eq(matches.status, 'finished')));
    if (finished.length) throw new AppError('HAS_FINISHED_MATCHES', 409, 'Stage has finished matches');
    if (existing.length && !body.replace) throw new AppError('FIXTURES_ALREADY_EXIST', 409, 'Fixtures already exist');
    if (body.replace) await db.delete(matches).where(eq(matches.stageId, stage.id));
    const teamRows = await db.select().from(stageTeamGroups).where(eq(stageTeamGroups.stageId, stage.id));
    const teamIds = teamRows.map((t) => t.teamId);
    if (teamIds.length < 2) throw new AppError('NOT_ENOUGH_TEAMS', 422, 'Not enough teams');
    const rounds = stage.legs === 2 ? doubleRoundRobin(teamIds) : roundRobin(teamIds);
    let matchday = 1; let created = 0;
    const start = new Date(body.startDate);
    for (const round of rounds) {
      for (const [home, away] of round) {
        const scheduledAt = new Date(start.getTime() + (matchday - 1) * body.intervalDays * 86400_000);
        await db.insert(matches).values({
          tenantId: ctx.tenantId, clubId: ctx.clubId, seasonId: comp.seasonId, divisionId: comp.divisionId,
          competitionId: comp.id, stageId: stage.id, matchday, homeTeamId: home, awayTeamId: away,
          isOwnMatch: false, scheduledAt, status: 'scheduled',
        });
        created++;
      }
      matchday++;
    }
    return reply.status(201).send({ created });
  });

  app.post('/:clubId/competitions/:id/stages/:stageId/advance', { preHandler: [authenticate, clubContext, requirePermission('competition.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const { id, stageId } = z.object({ id: z.string().uuid(), stageId: z.string().uuid() }).parse(req.params);
    const [stage] = await db.select().from(competitionStages).where(and(eq(competitionStages.id, stageId), eq(competitionStages.competitionId, id)));
    if (!stage) throw new AppError('NOT_FOUND', 404, 'Stage not found');
    const prevStages = await db.select().from(competitionStages).where(eq(competitionStages.competitionId, id));
    const prev = prevStages.filter((s) => s.sequence < stage.sequence && (s.type === 'league' || s.type === 'group')).sort((a, b) => b.sequence - a.sequence)[0];
    if (!prev) throw new AppError('STAGE_NOT_FINISHED', 409, 'No previous stage');
    const [comp] = await db.select().from(competitions).where(eq(competitions.id, id));
    const teams = await db.select().from(competitionTeams).where(eq(competitionTeams.competitionId, id));
    const teamIds = teams.map((t) => t.id);
    const ms = await db.select().from(matches).where(and(eq(matches.stageId, prev.id), eq(matches.status, 'finished')));
    const table = computeStandings(teamIds, ms.map((m) => ({ homeTeamId: m.homeTeamId, awayTeamId: m.awayTeamId, homeScore: m.homeScore ?? 0, awayScore: m.awayScore ?? 0, status: m.status })), { pointsWin: comp.pointsWin, pointsDraw: comp.pointsDraw, pointsLoss: comp.pointsLoss, tiebreakers: comp.tiebreakers });
    const count = stage.advanceCount ?? Math.min(stage.advanceCount ?? 4, table.length);
    const qualified = table.slice(0, count).map((r) => r.teamId);
    if (qualified.length < 2) throw new AppError('STAGE_NOT_FINISHED', 409, 'Not enough qualified teams');
    let created = 0;
    const round = qualified.length / 2;
    for (let i = 0; i < round; i++) {
      const home = qualified[i]; const away = qualified[qualified.length - 1 - i];
      const tieKey = `R1-${i}`;
      for (let leg = 1; leg <= stage.legs; leg++) {
        await db.insert(matches).values({
          tenantId: ctx.tenantId, clubId: ctx.clubId, seasonId: comp.seasonId, divisionId: comp.divisionId,
          competitionId: id, stageId: stage.id, roundLabel: 'R1', matchday: null,
          homeTeamId: leg === 1 ? home : away, awayTeamId: leg === 1 ? away : home,
          isOwnMatch: false, status: 'scheduled', tieKey, leg,
        });
        created++;
      }
    }
    return reply.status(201).send({ created });
  });

  // Matches
  app.get('/:clubId/matches', { preHandler: [authenticate, clubContext, requirePermission('competition.read')] }, async (req) => {
    const ctx = req.ctx!;
    const q = z.object({ seasonId: z.string().uuid().optional(), divisionId: z.string().uuid().optional(), competitionId: z.string().uuid().optional(), status: z.string().optional(), from: z.string().optional(), to: z.string().optional(), ownOnly: z.string().optional() }).parse(req.query);
    const where = [eq(matches.clubId, ctx.clubId)];
    if (q.seasonId) where.push(eq(matches.seasonId, q.seasonId));
    if (q.divisionId) where.push(eq(matches.divisionId, q.divisionId));
    if (q.competitionId) where.push(eq(matches.competitionId, q.competitionId));
    if (q.status) where.push(eq(matches.status, q.status as any));
    if (q.ownOnly === 'true') where.push(eq(matches.isOwnMatch, true));
    if (q.from) where.push(sql`${matches.scheduledAt} >= ${q.from}::timestamptz`);
    if (q.to) where.push(sql`${matches.scheduledAt} <= ${q.to}::timestamptz`);
    const order = q.from || q.to ? sql`${matches.scheduledAt} asc` : undefined;
    const base = db.select().from(matches).where(and(...where));
    const rows = order ? await base.orderBy(order) : await base;
    const names = await teamNames(ctx.clubId, q.competitionId ?? '');
    return rows.map((m) => ({ ...m, homeName: names.get(m.homeTeamId) ?? m.homeTeamId, awayName: names.get(m.awayTeamId) ?? m.awayTeamId }));
  });
  app.post('/:clubId/competitions/:id/matches', { preHandler: [authenticate, clubContext, requirePermission('competition.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ stageId: z.string().uuid().optional(), roundLabel: z.string().max(40).optional(), matchday: z.number().int().optional(), homeTeamId: z.string().uuid(), awayTeamId: z.string().uuid(), venueId: z.string().uuid().optional(), venueText: z.string().max(160).optional(), scheduledAt: z.string().optional(), durationMinutes: z.number().int().optional() }).parse(req.body);
    const [comp] = await db.select().from(competitions).where(and(eq(competitions.id, id), eq(competitions.clubId, ctx.clubId)));
    if (!comp) throw new AppError('NOT_FOUND', 404, 'Competition not found');
    await assertSeasonOpen(comp.seasonId);
    const teams = await db.select().from(competitionTeams).where(eq(competitionTeams.competitionId, id));
    const ids = new Set(teams.map((t) => t.id));
    if (!ids.has(body.homeTeamId) || !ids.has(body.awayTeamId)) throw new AppError('TEAM_NOT_IN_COMPETITION', 422, 'Team not in competition');
    const isOwnMatch = teams.find((t) => t.id === body.homeTeamId)?.isOwnClub || teams.find((t) => t.id === body.awayTeamId)?.isOwnClub;
    const [m] = await db.insert(matches).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, seasonId: comp.seasonId, divisionId: comp.divisionId, competitionId: id, ...body, scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : null, isOwnMatch: !!isOwnMatch }).returning();
    return reply.status(201).send(m);
  });
  app.patch('/:clubId/matches/:mid', { preHandler: [authenticate, clubContext, requirePermission('competition.write')] }, async (req) => {
    const ctx = req.ctx!; const { mid } = z.object({ mid: z.string().uuid() }).parse(req.params);
    const body = z.object({ roundLabel: z.string().max(40).optional(), matchday: z.number().int().optional(), venueId: z.string().uuid().nullable().optional(), venueText: z.string().max(160).nullable().optional(), scheduledAt: z.string().nullable().optional(), durationMinutes: z.number().int().nullable().optional() }).parse(req.body);
    const [existing] = await db.select().from(matches).where(and(eq(matches.id, mid), eq(matches.clubId, ctx.clubId)));
    if (!existing) throw new AppError('NOT_FOUND', 404, 'Match not found');
    await assertSeasonOpen(existing.seasonId);
    const [u] = await db.update(matches).set({ ...body, scheduledAt: body.scheduledAt === undefined ? undefined : body.scheduledAt === null ? null : new Date(body.scheduledAt), updatedAt: new Date() }).where(and(eq(matches.id, mid), eq(matches.clubId, ctx.clubId))).returning();
    return u;
  });
  app.post('/:clubId/matches/:mid/result', { preHandler: [authenticate, clubContext, requirePermission('competition.write')] }, async (req) => {
    const ctx = req.ctx!; const { mid } = z.object({ mid: z.string().uuid() }).parse(req.params);
    const body = z.object({ homeScore: z.number().int().min(0), awayScore: z.number().int().min(0), homePenalties: z.number().int().min(0).optional(), awayPenalties: z.number().int().min(0).optional() }).parse(req.body);
    const [m] = await db.select().from(matches).where(and(eq(matches.id, mid), eq(matches.clubId, ctx.clubId)));
    if (!m) throw new AppError('NOT_FOUND', 404, 'Match not found');
    const [comp] = await db.select().from(competitions).where(eq(competitions.id, m.competitionId));
    const [season] = await db.select().from(seasons).where(eq(seasons.id, m.seasonId));
    if (season.status === 'closed') throw new AppError('SEASON_CLOSED', 409, 'Season is closed');
    const isKnockout = comp.format === 'knockout' || comp.format === 'league_knockout' || comp.format === 'groups_knockout';
    if (body.homePenalties !== undefined || body.awayPenalties !== undefined) {
      if (!isKnockout) throw new AppError('PENALTIES_NOT_ALLOWED', 422, 'Penalties not allowed');
    }
    if (isKnockout && body.homeScore === body.awayScore) {
      if (body.homePenalties === undefined || body.awayPenalties === undefined) throw new AppError('PENALTIES_REQUIRED', 422, 'Penalties required');
    }
    const [u] = await db.update(matches).set({ homeScore: body.homeScore, awayScore: body.awayScore, homePenalties: body.homePenalties ?? null, awayPenalties: body.awayPenalties ?? null, status: 'finished', finishedAt: new Date(), updatedAt: new Date() }).where(eq(matches.id, mid)).returning();
    await audit({ tenantId: ctx.tenantId, clubId: ctx.clubId, actorType: 'user', actorUserId: req.authUser!.id, action: 'match.result', entityType: 'match', entityId: mid, after: u, ip: req.ip });
    return u;
  });
  app.post('/:clubId/matches/:mid/status', { preHandler: [authenticate, clubContext, requirePermission('competition.write')] }, async (req) => {
    const ctx = req.ctx!; const { mid } = z.object({ mid: z.string().uuid() }).parse(req.params);
    const body = z.object({ status: z.enum(['postponed', 'cancelled', 'scheduled', 'live']), scheduledAt: z.string().optional() }).parse(req.body);
    const [u] = await db.update(matches).set({ status: body.status, scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : undefined, updatedAt: new Date() }).where(and(eq(matches.id, mid), eq(matches.clubId, ctx.clubId))).returning();
    if (!u) throw new AppError('NOT_FOUND', 404, 'Match not found');
    return u;
  });

  // Standings & bracket
  app.get('/:clubId/competitions/:id/standings', { preHandler: [authenticate, clubContext, requirePermission('competition.read')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const q = z.object({ stageId: z.string().uuid().optional() }).parse(req.query);
    const [comp] = await db.select().from(competitions).where(and(eq(competitions.id, id), eq(competitions.clubId, ctx.clubId)));
    if (!comp) throw new AppError('NOT_FOUND', 404, 'Competition not found');
    if (comp.format === 'friendly') return [];
    const teams = await db.select().from(competitionTeams).where(eq(competitionTeams.competitionId, id));
    const teamIds = teams.map((t) => t.id);
    const where = [eq(matches.competitionId, id), eq(matches.status, 'finished')];
    if (q.stageId) where.push(eq(matches.stageId, q.stageId));
    const ms = await db.select().from(matches).where(and(...where));
    const table = computeStandings(teamIds, ms.map((m) => ({ homeTeamId: m.homeTeamId, awayTeamId: m.awayTeamId, homeScore: m.homeScore ?? 0, awayScore: m.awayScore ?? 0, status: m.status })), { pointsWin: comp.pointsWin, pointsDraw: comp.pointsDraw, pointsLoss: comp.pointsLoss, tiebreakers: comp.tiebreakers });
    const names = await teamNames(ctx.clubId, id);
    const out = table.map((r, i) => ({ ...r, name: names.get(r.teamId) ?? r.teamId, position: i + 1, prevPosition: undefined as number | undefined }));
    for (const r of out) {
      const [t] = await db.select().from(competitionTeams).where(eq(competitionTeams.id, r.teamId));
      r.prevPosition = t?.prevPosition ?? undefined;
      if (t && t.prevPosition == null) await db.update(competitionTeams).set({ prevPosition: r.position }).where(eq(competitionTeams.id, r.teamId));
    }
    return out;
  });
  app.get('/:clubId/competitions/:id/bracket', { preHandler: [authenticate, clubContext, requirePermission('competition.read')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const ms = await db.select().from(matches).where(and(eq(matches.competitionId, id), eq(matches.clubId, ctx.clubId)));
    return bracketRounds(ms.map((m) => ({ id: m.id, roundLabel: m.roundLabel, tieKey: m.tieKey, leg: m.leg, homeTeamId: m.homeTeamId, awayTeamId: m.awayTeamId, homeScore: m.homeScore, awayScore: m.awayScore, homePenalties: m.homePenalties, awayPenalties: m.awayPenalties, status: m.status })));
  });
};
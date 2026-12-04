import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { athleteMatchStats, athletes, rosterEntries, divisions, matches, matchStaff, staffMembers, injuries } from '../../db/schema/index.js';
import { registerReportProvider } from '../reports/registry.js';

export function registerHistoryReport() {
  registerReportProvider({ module: 'history', tabKey: 'history', label: 'Históricos', permission: 'history.read', basePath: '/history' });
}

type Ctx = { tenantId: string; clubId: string };
type Q = { kind?: string; seasonId?: string; divisionId?: string; from?: string; to?: string };

function inRange(occurred: string, from?: string, to?: string): boolean {
  if (from && occurred < from) return false;
  if (to && occurred > to) return false;
  return true;
}

async function clubAthleteIds(ctx: Ctx): Promise<string[]> {
  const rows = await db.select({ aid: rosterEntries.athleteId }).from(rosterEntries).where(and(eq(rosterEntries.clubId, ctx.clubId), isNull(rosterEntries.leftOn)));
  return [...new Set(rows.map((r) => r.aid))];
}

export async function historyReport(ctx: Ctx, q: Q) {
  const kind = q.kind ?? 'scorers';
  if (kind === 'injuries') return injuriesReport(ctx, q);
  if (kind === 'availability') return availabilityReport(ctx, q);
  if (kind === 'staff') return staffReport(ctx, q);
  return statsReport(ctx, q, kind);
}

async function statsReport(ctx: Ctx, q: Q, kind: string) {
  const where = [eq(athleteMatchStats.clubId, ctx.clubId)];
  if (q.seasonId) where.push(eq(athleteMatchStats.seasonId, q.seasonId));
  if (q.divisionId) where.push(eq(athleteMatchStats.divisionId, q.divisionId));
  const rows = await db.select({ s: athleteMatchStats, a: athletes }).from(athleteMatchStats)
    .innerJoin(athletes, eq(athleteMatchStats.athleteId, athletes.id)).where(and(...where));

  const statKey = kind === 'assists' ? 'assist' : kind === 'cards' ? null : 'goal';
  const agg = new Map<string, { name: string; matches: number; starts: number; minutes: number; goals: number; assists: number; yellow: number; red: number }>();
  for (const { s, a } of rows) {
    const key = a.id;
    if (!agg.has(key)) agg.set(key, { name: `${a.firstName} ${a.lastName}`, matches: 0, starts: 0, minutes: 0, goals: 0, assists: 0, yellow: 0, red: 0 });
    const o = agg.get(key)!;
    o.matches++; if (s.started) o.starts++;
    o.minutes += s.minutesPlayed ?? 0;
    o.goals += Number(s.stats?.goal ?? 0);
    o.assists += Number(s.stats?.assist ?? 0);
    o.yellow += Number(s.stats?.yellow_card ?? 0);
    o.red += Number(s.stats?.red_card ?? 0);
  }
  let list = [...agg.values()];
  if (kind === 'assists') list.sort((x, y) => y.assists - x.assists);
  else if (kind === 'cards') list.sort((x, y) => (y.yellow + y.red) - (x.yellow + x.red));
  else if (kind === 'minutes') list.sort((x, y) => y.minutes - x.minutes);
  else list.sort((x, y) => y.goals - x.goals);

  if (kind === 'cards') {
    return { headers: ['Atleta', 'Partidos', 'Amarillas', 'Rojas', 'Total'], rows: list.map((o) => [o.name, o.matches, o.yellow, o.red, o.yellow + o.red]) };
  }
  if (kind === 'minutes') {
    return { headers: ['Atleta', 'Partidos', 'Titulares', 'Minutos'], rows: list.map((o) => [o.name, o.matches, o.starts, o.minutes]) };
  }
  if (kind === 'assists') {
    return { headers: ['Atleta', 'Partidos', 'Asistencias'], rows: list.map((o) => [o.name, o.matches, o.assists]) };
  }
  return { headers: ['Atleta', 'Partidos', 'Goles'], rows: list.map((o) => [o.name, o.matches, o.goals]) };
}

async function staffReport(ctx: Ctx, q: Q) {
  const where = [eq(matches.clubId, ctx.clubId), eq(matches.isOwnMatch, true)];
  if (q.seasonId) where.push(eq(matches.seasonId, q.seasonId));
  if (q.divisionId) where.push(eq(matches.divisionId, q.divisionId));
  const ms = await db.select({ m: matches, sm: matchStaff, st: staffMembers }).from(matchStaff)
    .innerJoin(matches, eq(matchStaff.matchId, matches.id))
    .innerJoin(staffMembers, eq(matchStaff.staffMemberId, staffMembers.id))
    .where(and(...where));
  const agg = new Map<string, { name: string; matches: number; won: number; drawn: number; lost: number; gf: number; ga: number }>();
  for (const { m, st } of ms) {
    if (!agg.has(st.id)) agg.set(st.id, { name: `${st.firstName} ${st.lastName}`, matches: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0 });
    const o = agg.get(st.id)!;
    if (m.status === 'finished') {
      o.matches++;
      const gf = m.homeScore ?? 0, ga = m.awayScore ?? 0;
      o.gf += gf; o.ga += ga;
      if (gf > ga) o.won++; else if (gf === ga) o.drawn++; else o.lost++;
    }
  }
  const list = [...agg.values()].sort((a, b) => b.matches - a.matches);
  return { headers: ['Entrenador', 'Partidos', 'Ganados', 'Empatados', 'Perdidos', 'GF', 'GC', '% Efect.'], rows: list.map((o) => [o.name, o.matches, o.won, o.drawn, o.lost, o.gf, o.ga, o.matches ? `${Math.round((o.won * 3 + o.drawn) / (o.matches * 3) * 100)}%` : '0%']) };
}

async function injuriesReport(ctx: Ctx, q: Q) {
  const aids = await clubAthleteIds(ctx);
  if (!aids.length) return { headers: ['Tipo', 'Zona', 'Casos', 'Días de baja'], rows: [] };
  const rows = await db.select().from(injuries).where(eq(injuries.tenantId, ctx.tenantId));
  const filtered = rows.filter((r) => aids.includes(r.athleteId) && inRange(r.occurredOn, q.from, q.to));
  const agg = new Map<string, { type: string; part: string; cases: number; days: number }>();
  for (const r of filtered) {
    const key = `${r.injuryType}|${r.bodyPart}`;
    if (!agg.has(key)) agg.set(key, { type: r.injuryType, part: r.bodyPart, cases: 0, days: 0 });
    const o = agg.get(key)!;
    o.cases++;
    if (r.clearedOn) o.days += Math.max(0, Math.round((new Date(r.clearedOn).getTime() - new Date(r.occurredOn).getTime()) / 86400000));
  }
  const list = [...agg.values()].sort((a, b) => b.cases - a.cases);
  return { headers: ['Tipo', 'Zona', 'Casos', 'Días de baja'], rows: list.map((o) => [o.type, o.part, o.cases, o.days]) };
}

async function availabilityReport(ctx: Ctx, q: Q) {
  const aids = await clubAthleteIds(ctx);
  const divs = await db.select().from(divisions).where(eq(divisions.clubId, ctx.clubId));
  const injuryRows = aids.length ? (await db.select().from(injuries).where(eq(injuries.tenantId, ctx.tenantId))).filter((r) => aids.includes(r.athleteId) && r.status !== 'cleared') : [];
  const injured = new Set(injuryRows.map((r) => r.athleteId));
  const out: any[] = [];
  for (const d of divs) {
    const entries = await db.select({ aid: rosterEntries.athleteId }).from(rosterEntries).where(and(eq(rosterEntries.clubId, ctx.clubId), eq(rosterEntries.divisionId, d.id), isNull(rosterEntries.leftOn)));
    const ids = [...new Set(entries.map((e) => e.aid))];
    const inj = ids.filter((id) => injured.has(id)).length;
    out.push([d.name, ids.length, ids.length - inj, inj]);
  }
  return { headers: ['División', 'Total', 'Disponibles', 'Lesionados'], rows: out };
}
import { and, desc, eq, isNull } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { athleteMatchStats, athletes, rosterEntries, divisions, matches, matchStaff, staffMembers, injuries, healthMeasurements, performanceTests } from '../../db/schema/index.js';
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
  if (kind === 'health') return healthReport(ctx, q);
  if (kind === 'performance') return performanceReport(ctx, q);
  return statsReport(ctx, q, kind);
}

async function statsReport(ctx: Ctx, q: Q, kind: string) {
  const where = [eq(athleteMatchStats.clubId, ctx.clubId)];
  if (q.seasonId) where.push(eq(athleteMatchStats.seasonId, q.seasonId));
  if (q.divisionId) where.push(eq(athleteMatchStats.divisionId, q.divisionId));
  const rows = await db.select({ s: athleteMatchStats, a: athletes }).from(athleteMatchStats)
    .innerJoin(athletes, eq(athleteMatchStats.athleteId, athletes.id)).where(and(...where));

  const agg = new Map<string, { name: string; matches: number; starts: number; minutes: number; goals: number; assists: number; yellow: number; red: number }>();
  for (const { s, a } of rows) {
    const key = a.id;
    if (!agg.has(key)) agg.set(key, { name: `${a.firstName} ${a.lastName}`, matches: 0, starts: 0, minutes: 0, goals: 0, assists: 0, yellow: 0, red: 0 });
    const o = agg.get(key)!;
    o.matches++; if (s.started) o.starts++;
    o.minutes += s.minutesPlayed ?? 0;
    o.goals += Number((s.stats as any)?.goal ?? 0);
    o.assists += Number((s.stats as any)?.assist ?? 0);
    o.yellow += Number((s.stats as any)?.yellow_card ?? 0);
    o.red += Number((s.stats as any)?.red_card ?? 0);
  }
  const rowsWithId = [...agg.entries()].map(([id, o]) => ({ id, ...o }));
  if (kind === 'assists') rowsWithId.sort((x, y) => y.assists - x.assists);
  else if (kind === 'cards') rowsWithId.sort((x, y) => (y.yellow + y.red) - (x.yellow + x.red));
  else if (kind === 'minutes') rowsWithId.sort((x, y) => y.minutes - x.minutes);
  else rowsWithId.sort((x, y) => y.goals - x.goals);

  if (kind === 'cards') return { headers: ['Atleta', 'Partidos', 'Amarillas', 'Rojas', 'Total', 'athleteId'], rows: rowsWithId.map((o) => [o.name, o.matches, o.yellow, o.red, o.yellow + o.red, o.id]) };
  if (kind === 'minutes') return { headers: ['Atleta', 'Partidos', 'Titulares', 'Minutos', 'athleteId'], rows: rowsWithId.map((o) => [o.name, o.matches, o.starts, o.minutes, o.id]) };
  if (kind === 'assists') return { headers: ['Atleta', 'Partidos', 'Asistencias', 'athleteId'], rows: rowsWithId.map((o) => [o.name, o.matches, o.assists, o.id]) };
  return { headers: ['Atleta', 'Partidos', 'Goles', 'athleteId'], rows: rowsWithId.map((o) => [o.name, o.matches, o.goals, o.id]) };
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
  if (!aids.length) return { headers: ['Atleta', 'Tipo', 'Zona', 'Estado', 'Fecha', 'Días de baja', 'athleteId'], rows: [] };
  const rows = await db.select({ i: injuries, a: athletes }).from(injuries).innerJoin(athletes, eq(injuries.athleteId, athletes.id)).where(eq(injuries.tenantId, ctx.tenantId));
  const filtered = rows.filter((r) => aids.includes(r.i.athleteId) && inRange(r.i.occurredOn, q.from, q.to));
  return { headers: ['Atleta', 'Tipo', 'Zona', 'Estado', 'Fecha', 'Días de baja', 'athleteId'], rows: filtered.map((r) => [`${r.a.firstName} ${r.a.lastName}`, r.i.injuryType, r.i.bodyPart, r.i.status, r.i.occurredOn, r.i.clearedOn ? Math.max(0, Math.round((new Date(r.i.clearedOn).getTime() - new Date(r.i.occurredOn).getTime()) / 86400000)) : '', r.i.athleteId]) };
}

async function availabilityReport(ctx: Ctx, _q: Q) {
  const aids = await clubAthleteIds(ctx);
  if (!aids.length) return { headers: ['Atleta', 'División', 'Disponibilidad', 'Última lesión', 'athleteId'], rows: [] };
  const entries = await db.select({ a: athletes, d: divisions }).from(rosterEntries).innerJoin(athletes, eq(rosterEntries.athleteId, athletes.id)).innerJoin(divisions, eq(rosterEntries.divisionId, divisions.id)).where(and(eq(rosterEntries.clubId, ctx.clubId), isNull(rosterEntries.leftOn)));
  const injuryRows = (await db.select().from(injuries).where(eq(injuries.tenantId, ctx.tenantId))).filter((r) => aids.includes(r.athleteId));
  const byAth = new Map<string, any>();
  for (const e of entries) {
    if (!byAth.has(e.a.id)) byAth.set(e.a.id, { name: `${e.a.firstName} ${e.a.lastName}`, division: e.d.name, id: e.a.id });
  }
  const rows = [...byAth.values()].map((a) => {
    const active = injuryRows.filter((r) => r.athleteId === a.id && r.status !== 'cleared').sort((x, y) => y.occurredOn.localeCompare(x.occurredOn))[0];
    return [a.name, a.division, active ? (active.status === 'rehab' ? 'Rehab' : 'Lesionado') : 'Disponible', active?.injuryType ?? '-', a.id];
  });
  return { headers: ['Atleta', 'División', 'Disponibilidad', 'Última lesión', 'athleteId'], rows };
}

async function healthReport(ctx: Ctx, _q: Q) {
  const aids = await clubAthleteIds(ctx);
  if (!aids.length) return { headers: ['Atleta', 'Fecha', 'Peso', 'IMC', '% grasa', 'FC reposo', 'Disponibilidad', 'athleteId'], rows: [] };
  const entries = await db.select({ a: athletes }).from(rosterEntries).innerJoin(athletes, eq(rosterEntries.athleteId, athletes.id)).where(and(eq(rosterEntries.clubId, ctx.clubId), isNull(rosterEntries.leftOn)));
  const uniq = new Map(entries.map((e) => [e.a.id, e.a]));
  const rows = [] as any[];
  for (const a of uniq.values()) {
    const [m] = await db.select().from(healthMeasurements).where(eq(healthMeasurements.athleteId, a.id)).orderBy(desc(healthMeasurements.measuredOn)).limit(1);
    const [inj] = await db.select().from(injuries).where(eq(injuries.athleteId, a.id)).orderBy(desc(injuries.occurredOn)).limit(1);
    const active = inj && inj.status !== 'cleared';
    rows.push([`${a.firstName} ${a.lastName}`, m?.measuredOn ?? '-', m?.weightKg ?? '-', m?.bmi ?? '-', m?.bodyFatPct ?? '-', m?.restingHrBpm ?? '-', active ? (inj.status === 'rehab' ? 'Rehab' : 'Lesionado') : 'Disponible', a.id]);
  }
  return { headers: ['Atleta', 'Fecha', 'Peso', 'IMC', '% grasa', 'FC reposo', 'Disponibilidad', 'athleteId'], rows };
}

async function performanceReport(ctx: Ctx, _q: Q) {
  const aids = await clubAthleteIds(ctx);
  if (!aids.length) return { headers: ['Atleta', 'Métrica', 'Último', 'Mejor', 'Tendencia', 'athleteId'], rows: [] };
  const entries = await db.select({ a: athletes }).from(rosterEntries).innerJoin(athletes, eq(rosterEntries.athleteId, athletes.id)).where(and(eq(rosterEntries.clubId, ctx.clubId), isNull(rosterEntries.leftOn)));
  const uniq = new Map(entries.map((e) => [e.a.id, e.a]));
  const out: any[] = [];
  for (const a of uniq.values()) {
    const tests = await db.select().from(performanceTests).where(eq(performanceTests.athleteId, a.id)).orderBy(desc(performanceTests.measuredOn));
    const byMetric = new Map<string, any[]>();
    for (const t of tests) { if (!byMetric.has(t.metricKey)) byMetric.set(t.metricKey, []); byMetric.get(t.metricKey)!.push(t); }
    for (const [k, arr] of byMetric) {
      const last = arr[0];
      const prev = arr[1];
      const dirLower = ['sprint_30m', 'sprint_50m', 'sprint_100m', 'run_2km', 'run_5km', 'run_10km', 'agility'].includes(k) || String(last.unit || '').toLowerCase() === 's';
      const best = arr.reduce((b, t) => b == null ? t : ((dirLower ? Number(t.valueNumeric) < Number(b.valueNumeric) : Number(t.valueNumeric) > Number(b.valueNumeric)) ? t : b), null as any);
      let tr = '-';
      if (prev) { const d = Number(last.valueNumeric) - Number(prev.valueNumeric); const better = dirLower ? d < 0 : d > 0; tr = Math.abs(d) < 0.01 ? 'mantiene' : better ? 'mejora' : 'empeora'; }
      out.push([`${a.firstName} ${a.lastName}`, k, `${last.valueNumeric} ${last.unit}`, best ? `${best.valueNumeric} ${best.unit}` : '-', tr, a.id]);
    }
  }
  return { headers: ['Atleta', 'Métrica', 'Último', 'Mejor', 'Tendencia', 'athleteId'], rows: out };
}

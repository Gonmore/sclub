import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { athletes, clubs, divisions, healthMeasurements, injuries, injuryAttachments, injuryCatalog, medicalConditions, medicalDocuments, performanceMetricDefinitions, performanceTests, rosterEntries, athleteMatchStats, matches } from '../../db/schema/index.js';
import { authenticate } from '../../plugins/auth.js';
import { clubContext, requireModule, requirePermission } from '../../plugins/tenant-context.js';
import { AppError } from '../../lib/errors.js';

function ageOn(dateStr: string): number {
  const b = new Date(dateStr); const t = new Date();
  let a = t.getFullYear() - b.getFullYear();
  const m = t.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && t.getDate() < b.getDate())) a--;
  return a;
}
function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v); return Number.isFinite(n) ? n : null;
}
function bmi(heightCm: number | null, weightKg: number | null): string | null {
  if (!heightCm || !weightKg) return null;
  const m = heightCm / 100;
  if (!m) return null;
  return (weightKg / (m * m)).toFixed(2);
}
function trend(values: number[], direction: 'higher_better' | 'lower_better') {
  if (values.length < 2) return { label: 'sin_datos', delta: 0, pct: 0 };
  const prev = values[1];
  const curr = values[0];
  const delta = curr - prev;
  const pct = prev === 0 ? 0 : (delta / Math.abs(prev)) * 100;
  const improved = direction === 'lower_better' ? delta < 0 : delta > 0;
  const same = Math.abs(pct) < 1.5;
  return { label: same ? 'mantiene' : improved ? 'mejora' : 'empeora', delta, pct };
}
function refHealth(age: number, sex: string) {
  const female = sex === 'female';
  return {
    restingHrBpm: age < 14 ? [60, 85] : age < 16 ? [58, 82] : age < 18 ? [55, 78] : [50, 75],
    bodyFatPct: female ? (age < 14 ? [18, 28] : age < 16 ? [18, 27] : age < 18 ? [17, 26] : [18, 28]) : (age < 14 ? [12, 20] : age < 16 ? [10, 18] : age < 18 ? [10, 18] : [10, 18]),
    bmi: age < 14 ? [17, 22] : age < 16 ? [18, 23] : age < 18 ? [19, 24] : [19, 25],
    note: 'Referencia orientativa, no diagnostico.',
  };
}
function contextNote(ctx: string, label: string) {
  if (label === 'sin_datos' || label === 'mantiene') return 'Seguimiento estable.';
  if (ctx === 'offseason' && label === 'empeora') return 'En descanso una leve caida puede ser esperable; retomar progresion.';
  if (ctx === 'preseason' && label === 'mejora') return 'Esperable en pretemporada: buena adaptacion.';
  if (ctx === 'regular' && label === 'empeora') return 'En temporada regular conviene revisar carga/recuperacion.';
  return label === 'mejora' ? 'Evolucion positiva.' : 'Requiere atencion y seguimiento.';
}

const DEFAULT_METRICS = [
  { key:'sprint_30m', name:'Sprint 30m', unit:'s', direction:'lower_better' as const, category:'speed', captureFields:{value:true} },
  { key:'sprint_50m', name:'Sprint 50m', unit:'s', direction:'lower_better' as const, category:'speed', captureFields:{value:true} },
  { key:'sprint_100m', name:'Sprint 100m', unit:'s', direction:'lower_better' as const, category:'speed', captureFields:{value:true} },
  { key:'run_2km', name:'2 km', unit:'s', direction:'lower_better' as const, category:'endurance', captureFields:{value:true} },
  { key:'run_5km', name:'5 km', unit:'s', direction:'lower_better' as const, category:'endurance', captureFields:{value:true} },
  { key:'run_10km', name:'10 km', unit:'s', direction:'lower_better' as const, category:'endurance', captureFields:{value:true} },
  { key:'jump_cmj', name:'Salto CMJ bilateral', unit:'cm', direction:'higher_better' as const, category:'jump', captureFields:{value:true} },
  { key:'jump_left', name:'Salto pie izquierdo', unit:'cm', direction:'higher_better' as const, category:'jump', captureFields:{value:true} },
  { key:'jump_right', name:'Salto pie derecho', unit:'cm', direction:'higher_better' as const, category:'jump', captureFields:{value:true} },
  { key:'agility', name:'Agilidad/YoYo', unit:'s', direction:'lower_better' as const, category:'agility', captureFields:{value:true} },
]

async function ensureAthlete(ctx: any, aid: string) {
  const [a] = await db.select().from(athletes).where(and(eq(athletes.id, aid), eq(athletes.tenantId, ctx.tenantId)));
  if (!a) throw new AppError('NOT_FOUND', 404, 'Athlete not found');
  return a;
}

export const healthProgressRoutes: FastifyPluginAsync = async (app) => {
  app.get('/:clubId/health/catalog/injuries', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('medical.read')] }, async () => {
    const rows = await db.select().from(injuryCatalog).where(isNull(injuryCatalog.clubId));
    return rows.length ? rows : [
      { code:'ankle_sprain',name:'Esguince de tobillo',bodyPart:'tobillo' }, { code:'hamstring_strain',name:'Distension isquiotibial',bodyPart:'muslo posterior' },
      { code:'quad_strain',name:'Distension de cuadriceps',bodyPart:'muslo anterior' }, { code:'contusion',name:'Contusion',bodyPart:'general' },
      { code:'patellar_tendinopathy',name:'Tendinopatia rotuliana',bodyPart:'rodilla' }, { code:'pubalgia',name:'Pubalgia',bodyPart:'cadera' },
      { code:'calf_strain',name:'Lesion de gemelo',bodyPart:'pantorrilla' }, { code:'knee_sprain',name:'Esguince de rodilla',bodyPart:'rodilla' },
      { code:'plantar_fasciitis',name:'Fascitis plantar',bodyPart:'pie' }, { code:'low_back_pain',name:'Lumbalgia',bodyPart:'lumbar' },
      { code:'concussion',name:'Conmocion',bodyPart:'cabeza' }, { code:'fracture',name:'Fractura',bodyPart:'general' }, { code:'overload',name:'Sobrecarga',bodyPart:'general' },
    ];
  });

  app.get('/:clubId/health/metrics', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('physical.write')] }, async (req) => {
    const ctx = req.ctx!;
    const rows = await db.select().from(performanceMetricDefinitions).where(and(isNull(performanceMetricDefinitions.clubId)));
    const clubRows = await db.select().from(performanceMetricDefinitions).where(eq(performanceMetricDefinitions.clubId, ctx.clubId));
    const all = [...(rows.length ? rows : []), ...clubRows];
    const seen = new Set<string>();
    const merged = [...all, ...DEFAULT_METRICS.map((m) => ({ ...m, id: m.key, isSystem: true, isActive: true }))].filter((m: any) => {
      if (seen.has(m.key)) return false; seen.add(m.key); return true;
    });
    return merged;
  });

  app.post('/:clubId/health/metrics', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('physical.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const body = z.object({ key: z.string().min(1).max(80).optional(), name: z.string().min(1).max(120), unit: z.string().min(1).max(30), direction: z.enum(['higher_better','lower_better']), category: z.string().max(40).optional(), captureFields: z.record(z.boolean()).optional() }).parse(req.body);
    const key = body.key ?? body.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,80);
    const [row] = await db.insert(performanceMetricDefinitions).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, key, name: body.name, unit: body.unit, direction: body.direction, category: body.category ?? 'custom', captureFields: body.captureFields ?? { value: true }, isSystem: false, isActive: true }).returning();
    return reply.status(201).send(row);
  });

  app.get('/:clubId/athletes/:aid/health/measurements', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('medical.read')] }, async (req) => {
    const ctx = req.ctx!; const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    const a = await ensureAthlete(ctx, aid);
    const rows = await db.select().from(healthMeasurements).where(eq(healthMeasurements.athleteId, aid)).orderBy(desc(healthMeasurements.measuredOn), desc(healthMeasurements.createdAt));
    return { athleteId: aid, reference: refHealth(ageOn(a.birthDate), a.sex), items: rows };
  });

  app.post('/:clubId/athletes/:aid/health/measurements', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('medical.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    const a = await ensureAthlete(ctx, aid);
    const body = z.object({ measuredOn: z.string(), heightCm: z.string().optional(), weightKg: z.string().optional(), bodyFatPct: z.string().optional(), restingHrBpm: z.number().int().optional(), recoveryHrBpm: z.number().int().optional(), systolicBp: z.number().int().optional(), diastolicBp: z.number().int().optional(), waistCm: z.string().optional(), notes: z.string().optional() }).parse(req.body);
    const heightCm = num(body.heightCm); const weightKg = num(body.weightKg);
    const [prev] = await db.select().from(healthMeasurements).where(eq(healthMeasurements.athleteId, aid)).orderBy(desc(healthMeasurements.measuredOn), desc(healthMeasurements.createdAt)).limit(1);
    const [row] = await db.insert(healthMeasurements).values({
      tenantId: ctx.tenantId, athleteId: aid, measuredOn: body.measuredOn,
      heightCm: body.heightCm ?? null, weightKg: body.weightKg ?? null, bodyFatPct: body.bodyFatPct ?? null,
      bmi: bmi(heightCm, weightKg), restingHrBpm: body.restingHrBpm ?? null, recoveryHrBpm: body.recoveryHrBpm ?? null,
      systolicBp: body.systolicBp ?? null, diastolicBp: body.diastolicBp ?? null, waistCm: body.waistCm ?? null,
      notes: body.notes ?? null, recordedBy: req.authUser!.id,
    }).returning();
    const delta = (k: 'weightKg'|'bodyFatPct'|'restingHrBpm', label: string, dir: 'higher_better'|'lower_better') => {
      const curr = num((row as any)[k]); const old = prev ? num((prev as any)[k]) : null;
      if (curr == null || old == null) return { metric: label, previous: old, current: curr, delta: null, trend: 'sin_datos' };
      const d = curr - old; const improved = dir === 'lower_better' ? d < 0 : d > 0;
      return { metric: label, previous: old, current: curr, delta: d, trend: Math.abs(d) < 0.01 ? 'mantiene' : improved ? 'mejora' : 'empeora' };
    };
    const bmiDelta = () => {
      const curr = num(row.bmi); const old = prev ? num(prev.bmi) : null;
      if (curr == null || old == null) return { metric: 'IMC', previous: old, current: curr, delta: null, trend: 'sin_datos' };
      const d = curr - old; return { metric: 'IMC', previous: old, current: curr, delta: d, trend: Math.abs(d) < 0.1 ? 'mantiene' : d < 0 ? 'mejora' : 'empeora' };
    };
    return { item: row, summary: { reference: refHealth(ageOn(a.birthDate), a.sex), deltas: [delta('weightKg','Peso', 'lower_better'), bmiDelta(), delta('bodyFatPct','% grasa', 'lower_better'), delta('restingHrBpm','FC reposo', 'lower_better')], message: 'Guardado. Comparacion orientativa vs medicion anterior.' } };
  });

  app.get('/:clubId/athletes/:aid/health/injuries', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('medical.read')] }, async (req) => {
    const ctx = req.ctx!; const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    await ensureAthlete(ctx, aid);
    const rows = await db.select().from(injuries).where(eq(injuries.athleteId, aid)).orderBy(desc(injuries.occurredOn), desc(injuries.createdAt));
    const ids = rows.map((r) => r.id);
    const atts = ids.length ? await db.select().from(injuryAttachments).where(inArray(injuryAttachments.injuryId, ids)) : [];
    return rows.map((r) => ({ ...r, attachments: atts.filter((a) => a.injuryId === r.id) }));
  });

  app.post('/:clubId/athletes/:aid/health/injuries', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('medical.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    await ensureAthlete(ctx, aid);
    const body = z.object({ occurredOn: z.string(), context: z.enum(['match','training','other']), bodyPart: z.string().min(1), side: z.string().optional(), injuryType: z.string().min(1), customName: z.string().optional(), catalogKey: z.string().optional(), diagnosis: z.string().optional(), severity: z.enum(['minor','moderate','severe']), estimatedDaysOut: z.number().int().optional(), expectedReturnOn: z.string().optional(), notes: z.string().optional(), status: z.enum(['active','rehab','cleared']).optional(), fileIds: z.array(z.string().uuid()).optional() }).parse(req.body);
    const [row] = await db.insert(injuries).values({ tenantId: ctx.tenantId, athleteId: aid, occurredOn: body.occurredOn, context: body.context, bodyPart: body.bodyPart, side: body.side ?? null, injuryType: body.injuryType, diagnosis: body.diagnosis ?? null, severity: body.severity, estimatedDaysOut: body.estimatedDaysOut ?? null, expectedReturnOn: body.expectedReturnOn ?? null, notes: body.notes ?? null, customName: body.customName ?? null, catalogKey: body.catalogKey ?? null, status: body.status ?? 'active', reportedBy: req.authUser!.id }).returning();
    if (body.fileIds?.length) await db.insert(injuryAttachments).values(body.fileIds.map((fileId) => ({ tenantId: ctx.tenantId, injuryId: row.id, fileId, createdBy: req.authUser!.id })));
    return reply.status(201).send(row);
  });

  app.patch('/:clubId/athletes/:aid/health/injuries/:injuryId', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('medical.write')] }, async (req) => {
    const ctx = req.ctx!; const { aid, injuryId } = z.object({ aid: z.string().uuid(), injuryId: z.string().uuid() }).parse(req.params);
    await ensureAthlete(ctx, aid);
    const body = z.object({ status: z.enum(['active','rehab','cleared']).optional(), clearedOn: z.string().nullable().optional(), clearedNotes: z.string().nullable().optional(), notes: z.string().nullable().optional(), expectedReturnOn: z.string().nullable().optional() }).parse(req.body);
    const [row] = await db.update(injuries).set({ ...body, updatedAt: new Date() }).where(and(eq(injuries.id, injuryId), eq(injuries.athleteId, aid), eq(injuries.tenantId, ctx.tenantId))).returning();
    if (!row) throw new AppError('NOT_FOUND', 404, 'Injury not found');
    return row;
  });

  app.get('/:clubId/athletes/:aid/health/history', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('medical.read')] }, async (req) => {
    const ctx = req.ctx!; const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    await ensureAthlete(ctx, aid);
    const [ms, inj, conds, docs] = await Promise.all([
      db.select().from(healthMeasurements).where(eq(healthMeasurements.athleteId, aid)),
      db.select().from(injuries).where(eq(injuries.athleteId, aid)),
      db.select().from(medicalConditions).where(eq(medicalConditions.athleteId, aid)),
      db.select().from(medicalDocuments).where(eq(medicalDocuments.athleteId, aid)),
    ]);
    const items = [
      ...ms.map((m) => ({ type: 'measurement', date: m.measuredOn, title: 'Medicion de salud', detail: `Peso ${m.weightKg ?? '-'} kg ? IMC ${m.bmi ?? '-'} ? FC ${m.restingHrBpm ?? '-'} lpm`, id: m.id })),
      ...inj.map((i) => ({ type: 'injury', date: i.occurredOn, title: `Lesion: ${i.injuryType}`, detail: `${i.bodyPart} ? ${i.status}`, id: i.id })),
      ...conds.map((c) => ({ type: 'condition', date: c.diagnosedOn, title: `Condicion: ${c.name}`, detail: c.status, id: c.id })),
      ...docs.map((d) => ({ type: 'document', date: d.createdAt.toISOString().slice(0,10), title: `Documento: ${d.title}`, detail: d.docType, id: d.id })),
    ].sort((a,b) => b.date.localeCompare(a.date));
    return { items };
  });

  app.get('/:clubId/athletes/:aid/performance/tests', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('physical.write')] }, async (req) => {
    const ctx = req.ctx!; const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    await ensureAthlete(ctx, aid);
    const rows = await db.select().from(performanceTests).where(eq(performanceTests.athleteId, aid)).orderBy(desc(performanceTests.measuredOn), desc(performanceTests.createdAt));
    return { items: rows };
  });

  app.post('/:clubId/athletes/:aid/performance/tests', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('physical.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    await ensureAthlete(ctx, aid);
    const body = z.object({ measuredOn: z.string(), context: z.enum(['preseason','regular','offseason']), tests: z.array(z.object({ metricKey: z.string().min(1), metricId: z.string().uuid().optional(), valueNumeric: z.number(), secondaryValue: z.number().optional(), secondaryUnit: z.string().optional(), unit: z.string().min(1), notes: z.string().optional() })).min(1) }).parse(req.body);
    const inserted = await db.insert(performanceTests).values(body.tests.map((t) => ({ tenantId: ctx.tenantId, athleteId: aid, metricKey: t.metricKey, metricId: t.metricId ?? null, measuredOn: body.measuredOn, context: body.context, valueNumeric: String(t.valueNumeric), secondaryValue: t.secondaryValue == null ? null : String(t.secondaryValue), secondaryUnit: t.secondaryUnit ?? null, unit: t.unit, notes: t.notes ?? null, recordedBy: req.authUser!.id }))).returning();
    const metrics = await db.select().from(performanceMetricDefinitions);
    const byKey = new Map(metrics.map((m) => [m.key, m]));
    const summary = [] as any[];
    for (const t of inserted) {
      const prev = await db.select().from(performanceTests).where(and(eq(performanceTests.athleteId, aid), eq(performanceTests.metricKey, t.metricKey), sql`${performanceTests.measuredOn} < ${body.measuredOn}`)).orderBy(desc(performanceTests.measuredOn)).limit(3);
      const def = byKey.get(t.metricKey);
      const dir = (def?.direction as any) ?? 'higher_better';
      const series = [Number(t.valueNumeric), ...prev.map((p) => Number(p.valueNumeric))];
      const tr = trend(series, dir);
      summary.push({ metricKey: t.metricKey, name: def?.name ?? t.metricKey, unit: t.unit, context: body.context, ...tr, message: contextNote(body.context, tr.label) });
    }
    return reply.status(201).send({ items: inserted, summary });
  });

  app.get('/:clubId/athletes/:aid/performance/progress', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('physical.write')] }, async (req) => {
    const ctx = req.ctx!; const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    const q = z.object({ metricKeys: z.string().optional() }).parse(req.query);
    await ensureAthlete(ctx, aid);
    const keys = q.metricKeys ? q.metricKeys.split(',').map((s) => s.trim()).filter(Boolean) : null;
    const rows = await db.select().from(performanceTests).where(eq(performanceTests.athleteId, aid)).orderBy(desc(performanceTests.measuredOn), desc(performanceTests.createdAt));
    const metrics = await db.select().from(performanceMetricDefinitions);
    const byKey = new Map(metrics.map((m) => [m.key, m]));
    const grouped = new Map<string, any[]>();
    for (const r of rows) { if (keys && !keys.includes(r.metricKey)) continue; if (!grouped.has(r.metricKey)) grouped.set(r.metricKey, []); grouped.get(r.metricKey)!.push(r); }
    return { items: [...grouped.entries()].map(([metricKey, items]) => {
      const def = byKey.get(metricKey);
      const dir = (def?.direction as any) ?? 'higher_better';
      const vals = items.map((i) => Number(i.valueNumeric));
      const tr = trend(vals, dir);
      return { metricKey, name: def?.name ?? metricKey, unit: def?.unit ?? items[0]?.unit, direction: dir, trend: tr, last3: items.slice(0,3), best: items.reduce((best, i) => best == null ? i : ((dir === 'lower_better' ? Number(i.valueNumeric) < Number(best.valueNumeric) : Number(i.valueNumeric) > Number(best.valueNumeric)) ? i : best), null as any) };
    }) };
  });

  app.get('/:clubId/athletes/:aid/sports-summary', { preHandler: [authenticate, clubContext, requireModule('history')] }, async (req) => {
    const ctx = req.ctx!; const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    await ensureAthlete(ctx, aid);
    const stats = await db.select().from(athleteMatchStats).where(and(eq(athleteMatchStats.athleteId, aid), eq(athleteMatchStats.clubId, ctx.clubId)));
    const entries = await db.select({ divisionId: rosterEntries.divisionId, divisionName: divisions.name }).from(rosterEntries).innerJoin(divisions, eq(rosterEntries.divisionId, divisions.id)).where(and(eq(rosterEntries.athleteId, aid), eq(rosterEntries.clubId, ctx.clubId), isNull(rosterEntries.leftOn)));
    const categories = [...new Map(entries.map((e) => [e.divisionId, e.divisionName])).values()];
    const totals = { matches: stats.length, starts: stats.filter((s) => s.started).length, minutes: stats.reduce((a,s)=>a+(s.minutesPlayed??0),0), goals: stats.reduce((a,s)=>a+Number((s.stats as any)?.goal??0),0), assists: stats.reduce((a,s)=>a+Number((s.stats as any)?.assist??0),0), yellow: stats.reduce((a,s)=>a+Number((s.stats as any)?.yellow_card??0),0), red: stats.reduce((a,s)=>a+Number((s.stats as any)?.red_card??0),0) };
    return { athleteId: aid, categories, totals };
  });

  app.get('/:clubId/health/athletes-overview', { preHandler: [authenticate, clubContext, requireModule('history'), requirePermission('medical.read')] }, async (req) => {
    const ctx = req.ctx!;
    const q = z.object({ divisionId: z.string().uuid().optional(), search: z.string().optional() }).parse(req.query);
    const where = [eq(rosterEntries.clubId, ctx.clubId), isNull(rosterEntries.leftOn)];
    if (q.divisionId) where.push(eq(rosterEntries.divisionId, q.divisionId));
    const rows = await db.select({ athlete: athletes, entry: rosterEntries, division: divisions }).from(rosterEntries).innerJoin(athletes, eq(rosterEntries.athleteId, athletes.id)).innerJoin(divisions, eq(rosterEntries.divisionId, divisions.id)).where(and(...where));
    const byAth = new Map<string, any>();
    for (const r of rows) {
      const name = `${r.athlete.firstName} ${r.athlete.lastName}`.toLowerCase();
      if (q.search && !name.includes(q.search.toLowerCase()) && !(r.athlete.documentNumber ?? '').includes(q.search)) continue;
      if (!byAth.has(r.athlete.id)) byAth.set(r.athlete.id, { id: r.athlete.id, firstName: r.athlete.firstName, lastName: r.athlete.lastName, birthDate: r.athlete.birthDate, sex: r.athlete.sex, avatarUrl: r.athlete.avatarUrl, status: r.athlete.status, jerseyNumber: r.entry.jerseyNumber, categories: [] as string[] });
      const o = byAth.get(r.athlete.id);
      if (!o.categories.includes(r.division.name)) o.categories.push(r.division.name);
    }
    const items = await Promise.all([...byAth.values()].map(async (a) => {
      const [inj] = await db.select().from(injuries).where(and(eq(injuries.athleteId, a.id), inArray(injuries.status, ['active','rehab'] as any))).orderBy(desc(injuries.occurredOn)).limit(1);
      const [meas] = await db.select().from(healthMeasurements).where(eq(healthMeasurements.athleteId, a.id)).orderBy(desc(healthMeasurements.measuredOn)).limit(1);
      return { ...a, availability: inj ? (inj.status === 'rehab' ? 'rehab' : 'injured') : 'available', lastMeasurementOn: meas?.measuredOn ?? null };
    }));
    return { items };
  });
};

import 'dotenv/config';
import { and, eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { hashPassword } from '../lib/crypto.js';
import * as schema from './schema/index.js';
import * as relations from './schema/relations.js';
import { DISCIPLINE_CATALOG } from './seed-data/disciplines.js';
import { DEFAULT_STAFF_ROLES } from './seed-data/roles.js';
import { DEFAULT_FINANCE_CATEGORIES } from './seed-data/finance.js';
import { doubleRoundRobin } from '../modules/competitions/lib/competitions.js';

const { Pool } = pg;

export async function seedGlobalDisciplines(db: any) {
  for (const d of DISCIPLINE_CATALOG) {
    const existing = await db.query.disciplines.findFirst({ where: eq(schema.disciplines.code, d.code) });
    if (existing) continue;
    const [created] = await db.insert(schema.disciplines).values({ tenantId: null, code: d.code, name: d.name, periods: d.periods, playersOnField: d.playersOnField, maxCallups: d.maxCallups, maxSubstitutions: d.maxSubstitutions, tracksMinutes: d.tracksMinutes }).returning();
    if (d.positions.length) await db.insert(schema.disciplinePositions).values(d.positions.map((p) => ({ ...p, disciplineId: created.id })));
    if (d.eventTypes.length) await db.insert(schema.disciplineEventTypes).values(d.eventTypes.map((e) => ({ ...e, disciplineId: created.id })));
    if (d.formations.length) await db.insert(schema.disciplineFormations).values(d.formations.map((f) => ({ ...f, disciplineId: created.id })));
  }
}

async function ensureUser(db: any, email: string, fullName: string, password: string, isPlatformAdmin = false) {
  let u = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  if (!u) [u] = await db.insert(schema.users).values({ email, fullName, passwordHash: await hashPassword(password), isActive: true, isPlatformAdmin }).returning();
  return u;
}

async function ensureMembership(db: any, tenantId: string, userId: string, role: 'owner' | 'admin' | 'member') {
  const m = await db.query.tenantMemberships.findFirst({ where: and(eq(schema.tenantMemberships.tenantId, tenantId), eq(schema.tenantMemberships.userId, userId)) });
  if (!m) await db.insert(schema.tenantMemberships).values({ tenantId, userId, role, isActive: true });
}

export async function seedDemoData(db: any) {
  const owner = await ensureUser(db, 'demo@sclub.test', 'Demo Owner', 'Demo123!');
  const admin = await ensureUser(db, 'admin@sclub.test', 'Demo Admin', 'Admin123!');
  const member = await ensureUser(db, 'member@sclub.test', 'Demo Member', 'Member123!');

  let tenant = await db.query.tenants.findFirst({ where: eq(schema.tenants.slug, 'demo') });
  if (!tenant) {
    [tenant] = await db.insert(schema.tenants).values({ name: 'Club Demo', slug: 'demo', maxClubs: 3, maxModulesPerClub: 3, currency: 'BOB', timezone: 'America/La_Paz', locale: 'es-BO', createdBy: owner.id }).returning();
    await db.insert(schema.staffRoles).values(DEFAULT_STAFF_ROLES.map((r) => ({ tenantId: tenant.id, code: r.code, name: r.name, permissions: r.permissions, isSystem: true })));
    await db.insert(schema.financeCategories).values(DEFAULT_FINANCE_CATEGORIES.map((c) => ({ tenantId: tenant.id, direction: c.direction, code: c.code, name: c.name, isSystem: true })));
  }
  await ensureMembership(db, tenant.id, owner.id, 'owner');
  await ensureMembership(db, tenant.id, admin.id, 'admin');
  await ensureMembership(db, tenant.id, member.id, 'member');

  const football = await db.query.disciplines.findFirst({ where: eq(schema.disciplines.code, 'football') });
  let club = await db.query.clubs.findFirst({ where: eq(schema.clubs.slug, 'demo-fc') });
  if (!club) {
    [club] = await db.insert(schema.clubs).values({ tenantId: tenant.id, disciplineId: football.id, name: 'Demo FC', slug: 'demo-fc', city: 'La Paz' }).returning();
    for (const m of ['attendance', 'finance', 'history'] as const) await db.insert(schema.clubModules).values({ tenantId: tenant.id, clubId: club.id, module: m, enabledBy: owner.id });
  }

  let divs = await db.select().from(schema.divisions).where(eq(schema.divisions.clubId, club.id));
  if (divs.length < 2) {
    const [d1] = await db.insert(schema.divisions).values({ tenantId: tenant.id, clubId: club.id, branch: 'male', name: 'Sub-15', kind: 'youth', birthYearFrom: 2010, birthYearTo: 2015 }).returning();
    const [d2] = await db.insert(schema.divisions).values({ tenantId: tenant.id, clubId: club.id, branch: 'male', name: 'Mayor', kind: 'senior' }).returning();
    divs = [d1, d2];
  }
  const d1 = divs[0]; const d2 = divs[1] ?? divs[0];

  let athletes = await db.select().from(schema.athletes).where(eq(schema.athletes.tenantId, tenant.id));
  if (athletes.length === 0) {
    const names = [['Juan', 'Pérez', '1'], ['Luis', 'Gómez', '2'], ['Marco', 'Díaz', '3']];
    for (let i = 0; i < names.length; i++) {
      const [a] = await db.insert(schema.athletes).values({ tenantId: tenant.id, firstName: names[i][0], lastName: names[i][1], documentType: 'CI', documentNumber: names[i][2], birthDate: '2000-01-01', sex: 'male', email: `ath${i}@sclub.test` }).returning();
      await db.insert(schema.rosterEntries).values({ tenantId: tenant.id, clubId: club.id, divisionId: (i < 2 ? d1 : d2).id, athleteId: a.id, jerseyNumber: i + 1, joinedOn: '2020-01-01', isBillingPrimary: i === 0 });
    }
  }
  athletes = await db.select().from(schema.athletes).where(eq(schema.athletes.tenantId, tenant.id));

  let staff = await db.select().from(schema.staffMembers).where(eq(schema.staffMembers.clubId, club.id));
  if (staff.length === 0) {
    const roles = await db.select().from(schema.staffRoles).where(eq(schema.staffRoles.tenantId, tenant.id));
    const dt = roles.find((r: any) => r.code === 'dt'); const med = roles.find((r: any) => r.code === 'medical'); const treas = roles.find((r: any) => r.code === 'treasurer');
    const dtUser = await ensureUser(db, 'dt@sclub.test', 'DT Demo', 'Dt123!');
    const medUser = await ensureUser(db, 'med@sclub.test', 'Médica Demo', 'Med123!');
    const treasUser = await ensureUser(db, 'treasury@sclub.test', 'Tesorería Demo', 'Treas123!');
    const [s1] = await db.insert(schema.staffMembers).values({ tenantId: tenant.id, clubId: club.id, userId: dtUser.id, firstName: 'Carlos', lastName: 'DT', email: 'dt@sclub.test', isClubAdmin: false }).returning();
    const [s2] = await db.insert(schema.staffMembers).values({ tenantId: tenant.id, clubId: club.id, userId: medUser.id, firstName: 'Ana', lastName: 'Médica', email: 'med@sclub.test' }).returning();
    const [s3] = await db.insert(schema.staffMembers).values({ tenantId: tenant.id, clubId: club.id, userId: treasUser.id, firstName: 'Teresa', lastName: 'Tesorería', email: 'treasury@sclub.test' }).returning();
    await ensureMembership(db, tenant.id, dtUser.id, 'member');
    await ensureMembership(db, tenant.id, medUser.id, 'member');
    await ensureMembership(db, tenant.id, treasUser.id, 'member');
    if (dt) await db.insert(schema.staffAssignments).values({ tenantId: tenant.id, staffMemberId: s1.id, divisionId: d1.id, staffRoleId: dt.id, startsOn: '2020-01-01', isHead: true });
    if (med) await db.insert(schema.staffAssignments).values({ tenantId: tenant.id, staffMemberId: s2.id, divisionId: d1.id, staffRoleId: med.id, startsOn: '2020-01-01' });
    if (treas) await db.insert(schema.staffAssignments).values({ tenantId: tenant.id, staffMemberId: s3.id, divisionId: d1.id, staffRoleId: treas.id, startsOn: '2020-01-01' });
  }

  let season = await db.query.seasons.findFirst({ where: eq(schema.seasons.clubId, club.id) });
  if (!season) [season] = await db.insert(schema.seasons).values({ tenantId: tenant.id, clubId: club.id, name: '2026', startsOn: '2026-01-01', endsOn: '2026-12-31', status: 'active' }).returning();

  let opps = await db.select().from(schema.opponents).where(eq(schema.opponents.clubId, club.id));
  if (opps.length === 0) { for (const n of ['Rival A', 'Rival B']) { const [o] = await db.insert(schema.opponents).values({ tenantId: tenant.id, clubId: club.id, name: n }).returning(); opps.push(o); } }

  let comp = await db.query.competitions.findFirst({ where: eq(schema.competitions.clubId, club.id) });
  let own: any; let oppT: any; let st: any;
  if (!comp) {
    [comp] = await db.insert(schema.competitions).values({ tenantId: tenant.id, clubId: club.id, seasonId: season.id, divisionId: d1.id, name: 'Liga 2026', format: 'league', legs: 1 }).returning();
    [st] = await db.insert(schema.competitionStages).values({ competitionId: comp.id, name: 'Liga', type: 'league', sequence: 1, legs: 1 }).returning();
    [own] = await db.insert(schema.competitionTeams).values({ competitionId: comp.id, isOwnClub: true }).returning();
    for (const o of opps.slice(0, 2)) { const [t] = await db.insert(schema.competitionTeams).values({ competitionId: comp.id, opponentId: o.id }).returning(); if (!oppT) oppT = t; }
  } else {
    st = await db.query.competitionStages.findFirst({ where: eq(schema.competitionStages.competitionId, comp.id) });
    own = await db.query.competitionTeams.findFirst({ where: and(eq(schema.competitionTeams.competitionId, comp.id), eq(schema.competitionTeams.isOwnClub, true)) });
    oppT = await db.query.competitionTeams.findFirst({ where: and(eq(schema.competitionTeams.competitionId, comp.id), eq(schema.competitionTeams.isOwnClub, false)) });
  }

  let match = await db.query.matches.findFirst({ where: eq(schema.matches.clubId, club.id) });
  if (!match && own && oppT && st) {
    [match] = await db.insert(schema.matches).values({ tenantId: tenant.id, clubId: club.id, seasonId: season.id, divisionId: d1.id, competitionId: comp.id, stageId: st.id, homeTeamId: own.id, awayTeamId: oppT.id, isOwnMatch: true, status: 'scheduled', scheduledAt: new Date() }).returning();
  }

  // Historia deportiva: callups + eventos + stats + snapshot
  if (match && athletes.length >= 2) {
    const callups = await db.select().from(schema.matchCallups).where(eq(schema.matchCallups.matchId, match.id));
    if (callups.length === 0) {
      await db.insert(schema.matchCallups).values({ tenantId: tenant.id, matchId: match.id, athleteId: athletes[0].id, jerseyNumber: 1, isStarter: true, slotIndex: 0 });
      await db.insert(schema.matchCallups).values({ tenantId: tenant.id, matchId: match.id, athleteId: athletes[1].id, jerseyNumber: 2 });
    }
    const disc = await db.query.disciplines.findFirst({ where: eq(schema.disciplines.id, football.id) });
    const et = await db.query.disciplineEventTypes.findFirst({ where: eq(schema.disciplineEventTypes.disciplineId, football.id) });
    if (et) {
      const ev = await db.select().from(schema.matchEvents).where(eq(schema.matchEvents.matchId, match.id));
      if (!ev.length) await db.insert(schema.matchEvents).values({ id: crypto.randomUUID(), tenantId: tenant.id, matchId: match.id, eventTypeId: et.id, period: '1H', minute: 10, teamSide: 'own', athleteId: athletes[0].id, createdBy: owner.id });
    }
    const stats = await db.select().from(schema.athleteMatchStats).where(eq(schema.athleteMatchStats.matchId, match.id));
    if (!stats.length) await db.insert(schema.athleteMatchStats).values({ matchId: match.id, athleteId: athletes[0].id, tenantId: tenant.id, clubId: club.id, seasonId: season.id, divisionId: d1.id, competitionId: comp.id, started: true, minutesPlayed: 45, stats: { goal: 1 } });
    await db.insert(schema.seasonSnapshots).values({ tenantId: tenant.id, seasonId: season.id, subjectType: 'athlete', subjectId: athletes[0].id, data: { note: 'demo' }, generatedBy: owner.id }).onConflictDoNothing();
  }

  // Asistencia: sesión open + sesión cerrada con registros
  let sess = await db.query.attendanceSessions.findFirst({ where: eq(schema.attendanceSessions.clubId, club.id) });
  if (!sess) {
    const now = new Date();
    [sess] = await db.insert(schema.attendanceSessions).values({ tenantId: tenant.id, clubId: club.id, title: 'Entreno Demo', eventType: 'training', scheduledStart: new Date(now.getTime() - 5 * 60000), scheduledEnd: new Date(now.getTime() + 3600000), toleranceMinutes: 10, checkinOpensAt: new Date(now.getTime() - 1800000), checkinClosesAt: new Date(now.getTime() + 3600000), status: 'open', locationRequired: false }).returning();
    await db.insert(schema.attendanceSessionDivisions).values({ sessionId: sess.id, divisionId: d1.id });
  }
  const closed = await db.query.attendanceSessions.findFirst({ where: and(eq(schema.attendanceSessions.clubId, club.id), eq(schema.attendanceSessions.status, 'closed')) });
  if (!closed && athletes.length >= 2) {
    const now = new Date();
    const [cs] = await db.insert(schema.attendanceSessions).values({ tenantId: tenant.id, clubId: club.id, title: 'Entreno Anterior', eventType: 'training', scheduledStart: new Date(now.getTime() - 86400000), scheduledEnd: new Date(now.getTime() - 82800000), toleranceMinutes: 10, checkinOpensAt: new Date(now.getTime() - 90000000), checkinClosesAt: new Date(now.getTime() - 82800000), status: 'closed', locationRequired: false }).returning();
    await db.insert(schema.attendanceSessionDivisions).values({ sessionId: cs.id, divisionId: d1.id });
    await db.insert(schema.attendanceRecords).values({ tenantId: tenant.id, clubId: club.id, sessionId: cs.id, athleteId: athletes[0].id, status: 'present', source: 'qr' });
    await db.insert(schema.attendanceRecords).values({ tenantId: tenant.id, clubId: club.id, sessionId: cs.id, athleteId: athletes[1].id, status: 'late', source: 'qr' });
  }

  // Inventario: préstamo
  let items = await db.select().from(schema.inventoryItems).where(eq(schema.inventoryItems.clubId, club.id));
  if (items.length === 0) {
    const [cat] = await db.insert(schema.inventoryCategories).values({ tenantId: tenant.id, clubId: club.id, name: 'Activos', kind: 'asset' }).returning();
    const [item] = await db.insert(schema.inventoryItems).values({ tenantId: tenant.id, clubId: club.id, categoryId: cat.id, sku: 'BALON', name: 'Balón', kind: 'asset', qtyAvailable: 6, unitCost: '50.00' }).returning();
    await db.insert(schema.inventoryLots).values({ tenantId: tenant.id, clubId: club.id, itemId: item.id, quantity: 6, unitCost: '50.00', receivedOn: '2026-01-01' });
    items = [item];
  }
  const loans = await db.select().from(schema.inventoryLoans).where(eq(schema.inventoryLoans.clubId, club.id));
  if (!loans.length && items[0] && athletes[0]) await db.insert(schema.inventoryLoans).values({ tenantId: tenant.id, clubId: club.id, itemId: items[0].id, quantity: 1, recipientType: 'athlete', recipientId: athletes[0].id, dueOn: '2026-12-30', status: 'open' });

  // Finanzas: plan + cobro pagado + sueldo + auspicio + transferencia + gasto manual
  let plan = await db.query.feePlans.findFirst({ where: eq(schema.feePlans.clubId, club.id) });
  if (!plan) {
    [plan] = await db.insert(schema.feePlans).values({ tenantId: tenant.id, clubId: club.id, divisionId: d1.id, name: 'Mensualidad', amount: '200.00', currency: 'BOB', dueDay: 5, validFrom: '2020-01-01' }).returning();
  }
  const { generateFeeCharges } = await import('../modules/finance/finance.routes.js');
  const { record } = await import('../modules/finance/ledger.js');
  const now = new Date(); const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  await generateFeeCharges(club.id, period, undefined, owner.id);
  const charges = await db.select().from(schema.feeCharges).where(eq(schema.feeCharges.clubId, club.id));
  const unpaid = charges.find((c: any) => c.status === 'pending');
  if (unpaid) {
    await db.insert(schema.feePayments).values({ tenantId: tenant.id, chargeId: unpaid.id, amount: unpaid.amountDue, method: 'cash', paidAt: new Date(), receivedBy: owner.id });
    await db.update(schema.feeCharges).set({ amountPaid: unpaid.amountDue, status: 'paid' }).where(eq(schema.feeCharges.id, unpaid.id));
    await record({ tenantId: tenant.id, clubId: club.id, direction: 'income', categoryCode: 'fees', amount: unpaid.amountDue, currency: 'BOB', occurredOn: period + '-05', description: 'Pago demo', sourceType: 'fee_payment', sourceId: unpaid.id });
  }
  let contract = await db.query.salaryContracts.findFirst({ where: eq(schema.salaryContracts.clubId, club.id) });
  if (!contract && athletes[0]) {
    [contract] = await db.insert(schema.salaryContracts).values({ tenantId: tenant.id, clubId: club.id, payeeType: 'athlete', athleteId: athletes[0].id, divisionId: d1.id, amount: '1500.00', currency: 'BOB', payDay: 5, validFrom: '2020-01-01' }).returning();
    const [pay] = await db.insert(schema.salaryPayables).values({ tenantId: tenant.id, contractId: contract.id, period, amountDue: '1500.00', dueDate: period + '-05', status: 'paid', amountPaid: '1500.00' }).returning();
    const [sp] = await db.insert(schema.salaryPayments).values({ tenantId: tenant.id, payableId: pay.id, amount: '1500.00', method: 'bank_transfer', paidAt: new Date(), paidBy: owner.id }).returning();
    await record({ tenantId: tenant.id, clubId: club.id, direction: 'expense', categoryCode: 'salaries', amount: '1500.00', currency: 'BOB', occurredOn: period + '-05', description: 'Sueldo demo', sourceType: 'salary_payment', sourceId: sp.id });
  }
  let sponsor = await db.query.sponsorships.findFirst({ where: eq(schema.sponsorships.clubId, club.id) });
  if (!sponsor) {
    [sponsor] = await db.insert(schema.sponsorships).values({ tenantId: tenant.id, clubId: club.id, sponsorName: 'Patrocinador Demo', amount: '300.00', currency: 'BOB', recurrence: 'monthly', startsOn: '2026-01-01' }).returning();
    const [inst] = await db.insert(schema.sponsorshipInstallments).values({ tenantId: tenant.id, sponsorshipId: sponsor.id, dueOn: period + '-01', amount: '300.00', status: 'received', receivedAt: new Date() }).returning();
    await record({ tenantId: tenant.id, clubId: club.id, direction: 'income', categoryCode: 'sponsorship', amount: '300.00', currency: 'BOB', occurredOn: period + '-01', description: 'Auspicio demo', sourceType: 'sponsorship', sourceId: inst.id });
  }
  const transfers = await db.select().from(schema.playerTransfers).where(eq(schema.playerTransfers.clubId, club.id));
  if (!transfers.length && athletes[1]) await db.insert(schema.playerTransfers).values({ tenantId: tenant.id, clubId: club.id, athleteId: athletes[1].id, direction: 'out', counterpartyClub: 'Club Vecino', amount: '0.00', currency: 'BOB', transferDate: period + '-01' });
  await record({ tenantId: tenant.id, clubId: club.id, direction: 'expense', categoryCode: 'maintenance', amount: '50.00', currency: 'BOB', occurredOn: period + '-02', description: 'Mantenimiento demo', sourceType: 'manual' }).catch(() => {});

  // Médico: condición, lesión curada, antropometría
  if (athletes[0]) {
    const cond = await db.select().from(schema.medicalConditions).where(eq(schema.medicalConditions.athleteId, athletes[0].id));
    if (!cond.length) await db.insert(schema.medicalConditions).values({ tenantId: tenant.id, athleteId: athletes[0].id, name: 'Asma leve', diagnosedOn: '2020-01-01', status: 'chronic', recordedBy: owner.id });
    const inj = await db.select().from(schema.injuries).where(eq(schema.injuries.athleteId, athletes[0].id));
    if (!inj.length) await db.insert(schema.injuries).values({ tenantId: tenant.id, athleteId: athletes[0].id, occurredOn: '2026-01-01', context: 'training', bodyPart: 'rodilla', injuryType: 'esguince', severity: 'minor', status: 'cleared', clearedOn: '2026-01-15', reportedBy: owner.id });
    const anth = await db.select().from(schema.anthropometrics).where(eq(schema.anthropometrics.athleteId, athletes[0].id));
    if (!anth.length) await db.insert(schema.anthropometrics).values({ tenantId: tenant.id, athleteId: athletes[0].id, measuredOn: '2026-01-01', heightCm: '175.0', weightKg: '70.00', recordedBy: owner.id });
  }
  // Competencia activa rica: 10 equipos, 18 jornadas (ida y vuelta), media temporada jugada
  let rich = await db.query.competitions.findFirst({ where: and(eq(schema.competitions.clubId, club.id), eq(schema.competitions.name, 'Liga Clausura 2026')) });
  if (!rich) {
    const opps9: any[] = [];
    for (let i = 1; i <= 9; i++) {
      const nm = `Rival ${i}`;
      let o = (await db.select().from(schema.opponents).where(and(eq(schema.opponents.clubId, club.id), eq(schema.opponents.name, nm))))[0];
      if (!o) [o] = await db.insert(schema.opponents).values({ tenantId: tenant.id, clubId: club.id, name: nm }).returning();
      opps9.push(o);
    }
    [rich] = await db.insert(schema.competitions).values({ tenantId: tenant.id, clubId: club.id, seasonId: season.id, divisionId: d1.id, name: 'Liga Clausura 2026', format: 'league', legs: 2, status: 'in_progress', teamCount: 10 }).returning();
    const [st] = await db.insert(schema.competitionStages).values({ competitionId: rich.id, name: 'Liga', type: 'league', sequence: 1, legs: 2 }).returning();
    const [own] = await db.insert(schema.competitionTeams).values({ competitionId: rich.id, isOwnClub: true }).returning();
    const teamIds = [own.id];
    for (const o of opps9) { const [t] = await db.insert(schema.competitionTeams).values({ competitionId: rich.id, opponentId: o.id }).returning(); teamIds.push(t.id); }
    const rounds = doubleRoundRobin(teamIds);
    let md = 1; const start = new Date('2026-02-01');
    for (const round of rounds) {
      for (const [home, away] of round) {
        const sched = new Date(start.getTime() + (md - 1) * 7 * 86400_000);
        const mstatus: 'finished' | 'live' | 'scheduled' = md <= 4 ? 'finished' : md === 5 ? 'live' : 'scheduled';
        await db.insert(schema.matches).values({
          tenantId: tenant.id, clubId: club.id, seasonId: season.id, divisionId: d1.id, competitionId: rich.id, stageId: st.id,
          matchday: md, homeTeamId: home, awayTeamId: away, isOwnMatch: teamIds[0] === home || teamIds[0] === away,
          status: mstatus, scheduledAt: sched, homeScore: md <= 4 ? md % 3 : null, awayScore: md <= 4 ? md % 2 : null, finishedAt: md <= 4 ? sched : null,
        });
      }
      md++;
    }
  }
  // Auto-corrección: si la liga rica tiene matchday por partido (>18), reagrupar 5 por jornada
  if (rich) {
    const rm = await db.select().from(schema.matches).where(eq(schema.matches.competitionId, rich.id));
    const maxMd = rm.reduce((a: number, m: any) => Math.max(a, m.matchday ?? 0), 0);
    if (rm.length > 0 && maxMd > 18) {
      const ordered = [...rm].sort((a, b) => (a.scheduledAt?.getTime() ?? 0) - (b.scheduledAt?.getTime() ?? 0) || a.id.localeCompare(b.id));
      for (let i = 0; i < ordered.length; i++) {
        const md = Math.floor(i / 5) + 1;
        if (ordered[i].matchday !== md) await db.update(schema.matches).set({ matchday: md, updatedAt: new Date() }).where(eq(schema.matches.id, ordered[i].id));
      }
      console.log('Reagrupadas jornadas de Liga Clausura 2026 (5 por jornada)');
    }
  }
  console.log('Demo data seeded (tenant demo / club demo-fc)');
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');
  const pool = new Pool({ connectionString: url, max: 2 });
  const db = drizzle(pool, { schema: { ...schema, ...relations } });
  try {
    await seedGlobalDisciplines(db);
    if (process.env.SEED_DEMO_DATA === '1' || process.env.SEED_DEMO_DATA === 'true') await seedDemoData(db);
    const email = process.env.SEED_PLATFORM_ADMIN_EMAIL?.trim().toLowerCase();
    const name = process.env.SEED_PLATFORM_ADMIN_NAME?.trim() || 'Platform Admin';
    const password = process.env.SEED_PLATFORM_ADMIN_PASSWORD?.trim();
    if (!email) { console.log('SEED_PLATFORM_ADMIN_EMAIL not set; platform admin seed skipped'); return; }
    const existing = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
    if (existing) { if (!existing.isPlatformAdmin) { await db.update(schema.users).set({ isPlatformAdmin: true, isActive: true }).where(eq(schema.users.id, existing.id)); console.log(`Promoted: ${email}`); } else console.log(`Platform admin already exists: ${email}`); return; }
    await db.insert(schema.users).values({ email, fullName: name, passwordHash: password ? await hashPassword(password) : null, isPlatformAdmin: true, isActive: true });
    console.log(`Platform admin seeded: ${email}`);
  } finally { await pool.end(); }
}

main().catch((err) => { console.error(err); process.exit(1); });
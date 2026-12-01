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

export async function seedDemoData(db: any) {
  const email = 'demo@sclub.test';
  let owner = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  if (!owner) [owner] = await db.insert(schema.users).values({ email, fullName: 'Demo Owner', passwordHash: await hashPassword('Demo123!'), isActive: true }).returning();

  let tenant = await db.query.tenants.findFirst({ where: eq(schema.tenants.slug, 'demo') });
  if (!tenant) {
    [tenant] = await db.insert(schema.tenants).values({ name: 'Club Demo', slug: 'demo', maxClubs: 3, maxModulesPerClub: 3, currency: 'BOB', timezone: 'America/La_Paz', locale: 'es-BO', createdBy: owner.id }).returning();
    await db.insert(schema.tenantMemberships).values({ tenantId: tenant.id, userId: owner.id, role: 'owner', isActive: true });
    await db.insert(schema.staffRoles).values(DEFAULT_STAFF_ROLES.map((r) => ({ tenantId: tenant.id, code: r.code, name: r.name, permissions: r.permissions, isSystem: true })));
    await db.insert(schema.financeCategories).values(DEFAULT_FINANCE_CATEGORIES.map((c) => ({ tenantId: tenant.id, direction: c.direction, code: c.code, name: c.name, isSystem: true })));
  }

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
      if (i === 0) await db.insert(schema.medicalProfiles).values({ athleteId: a.id, tenantId: tenant.id, bloodType: 'O+', allergies: 'ninguna' });
    }
  }

  let staff = await db.select().from(schema.staffMembers).where(eq(schema.staffMembers.clubId, club.id));
  if (staff.length === 0) {
    const roles = await db.select().from(schema.staffRoles).where(eq(schema.staffRoles.tenantId, tenant.id));
    const dt = roles.find((r: any) => r.code === 'dt'); const med = roles.find((r: any) => r.code === 'medical');
    const [s1] = await db.insert(schema.staffMembers).values({ tenantId: tenant.id, clubId: club.id, firstName: 'Carlos', lastName: 'DT', email: 'dt@sclub.test', isClubAdmin: true }).returning();
    const [s2] = await db.insert(schema.staffMembers).values({ tenantId: tenant.id, clubId: club.id, firstName: 'Ana', lastName: 'Médica', email: 'med@sclub.test' }).returning();
    if (dt) await db.insert(schema.staffAssignments).values({ tenantId: tenant.id, staffMemberId: s1.id, divisionId: d1.id, staffRoleId: dt.id, startsOn: '2020-01-01', isHead: true });
    if (med) await db.insert(schema.staffAssignments).values({ tenantId: tenant.id, staffMemberId: s2.id, divisionId: d1.id, staffRoleId: med.id, startsOn: '2020-01-01' });
  }

  let season = await db.query.seasons.findFirst({ where: eq(schema.seasons.clubId, club.id) });
  if (!season) [season] = await db.insert(schema.seasons).values({ tenantId: tenant.id, clubId: club.id, name: '2026', startsOn: '2026-01-01', endsOn: '2026-12-31', status: 'active' }).returning();

  let opps = await db.select().from(schema.opponents).where(eq(schema.opponents.clubId, club.id));
  if (opps.length === 0) {
    for (const n of ['Rival A', 'Rival B']) { const [o] = await db.insert(schema.opponents).values({ tenantId: tenant.id, clubId: club.id, name: n }).returning(); opps.push(o); }
  }

  let comp = await db.query.competitions.findFirst({ where: eq(schema.competitions.clubId, club.id) });
  if (!comp) {
    [comp] = await db.insert(schema.competitions).values({ tenantId: tenant.id, clubId: club.id, seasonId: season.id, divisionId: d1.id, name: 'Liga 2026', format: 'league', legs: 1 }).returning();
    const [st] = await db.insert(schema.competitionStages).values({ competitionId: comp.id, name: 'Liga', type: 'league', sequence: 1, legs: 1 }).returning();
    const [own] = await db.insert(schema.competitionTeams).values({ competitionId: comp.id, isOwnClub: true }).returning();
    const oppTeams = [];
    for (const o of opps.slice(0, 2)) { const [t] = await db.insert(schema.competitionTeams).values({ competitionId: comp.id, opponentId: o.id }).returning(); oppTeams.push(t); }
    if (oppTeams[0]) await db.insert(schema.matches).values({ tenantId: tenant.id, clubId: club.id, seasonId: season.id, divisionId: d1.id, competitionId: comp.id, stageId: st.id, homeTeamId: own.id, awayTeamId: oppTeams[0].id, isOwnMatch: true, status: 'scheduled', scheduledAt: new Date() });
  }

  let ms = await db.select().from(schema.matches).where(eq(schema.matches.clubId, club.id));
  if (ms.length === 0) {
    let st = await db.query.competitionStages.findFirst({ where: eq(schema.competitionStages.competitionId, comp.id) });
    if (!st) [st] = await db.insert(schema.competitionStages).values({ competitionId: comp.id, name: 'Liga', type: 'league', sequence: 1, legs: 1 }).returning();
    let own = await db.query.competitionTeams.findFirst({ where: and(eq(schema.competitionTeams.competitionId, comp.id), eq(schema.competitionTeams.isOwnClub, true)) });
    if (!own) [own] = await db.insert(schema.competitionTeams).values({ competitionId: comp.id, isOwnClub: true }).returning();
    let oppT = await db.query.competitionTeams.findFirst({ where: and(eq(schema.competitionTeams.competitionId, comp.id), eq(schema.competitionTeams.isOwnClub, false)) });
    if (!oppT && opps[0]) [oppT] = await db.insert(schema.competitionTeams).values({ competitionId: comp.id, opponentId: opps[0].id }).returning();
    if (own && oppT) await db.insert(schema.matches).values({ tenantId: tenant.id, clubId: club.id, seasonId: season.id, divisionId: d1.id, competitionId: comp.id, stageId: st.id, homeTeamId: own.id, awayTeamId: oppT.id, isOwnMatch: true, status: 'scheduled', scheduledAt: new Date() });
  }

  let sess = await db.query.attendanceSessions.findFirst({ where: eq(schema.attendanceSessions.clubId, club.id) });
  if (!sess) {
    const now = new Date();
    [sess] = await db.insert(schema.attendanceSessions).values({ tenantId: tenant.id, clubId: club.id, title: 'Entreno Demo', eventType: 'training', scheduledStart: new Date(now.getTime() - 5 * 60000), scheduledEnd: new Date(now.getTime() + 3600000), toleranceMinutes: 10, checkinOpensAt: new Date(now.getTime() - 1800000), checkinClosesAt: new Date(now.getTime() + 3600000), status: 'open', locationRequired: false }).returning();
    await db.insert(schema.attendanceSessionDivisions).values({ sessionId: sess.id, divisionId: d1.id });
  }

  let items = await db.select().from(schema.inventoryItems).where(eq(schema.inventoryItems.clubId, club.id));
  if (items.length === 0) {
    const [cat] = await db.insert(schema.inventoryCategories).values({ tenantId: tenant.id, clubId: club.id, name: 'Activos', kind: 'asset' }).returning();
    const [item] = await db.insert(schema.inventoryItems).values({ tenantId: tenant.id, clubId: club.id, categoryId: cat.id, sku: 'BALON', name: 'Balón', kind: 'asset', qtyAvailable: 0 }).returning();
    await db.insert(schema.inventoryLots).values({ tenantId: tenant.id, clubId: club.id, itemId: item.id, quantity: 6, unitCost: '50.00', receivedOn: '2026-01-01' });
    await db.insert(schema.inventoryItems).values({ tenantId: tenant.id, clubId: club.id, categoryId: cat.id, sku: 'CONO', name: 'Cono', kind: 'training_material', qtyAvailable: 10 });
  }

  let plan = await db.query.feePlans.findFirst({ where: eq(schema.feePlans.clubId, club.id) });
  if (!plan) {
    [plan] = await db.insert(schema.feePlans).values({ tenantId: tenant.id, clubId: club.id, divisionId: d1.id, name: 'Mensualidad', amount: '200.00', currency: 'BOB', dueDay: 5, validFrom: '2020-01-01' }).returning();
    const { generateFeeCharges } = await import('../modules/finance/finance.routes.js');
    const now = new Date(); const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    await generateFeeCharges(club.id, period, undefined, owner.id);
    const charges = await db.select().from(schema.feeCharges).where(eq(schema.feeCharges.clubId, club.id));
    const unpaid = charges.find((c: any) => c.status === 'pending');
    if (unpaid) {
      const { record } = await import('../modules/finance/ledger.js');
      await db.insert(schema.feePayments).values({ tenantId: tenant.id, chargeId: unpaid.id, amount: unpaid.amountDue, method: 'cash', paidAt: new Date(), receivedBy: owner.id });
      await db.update(schema.feeCharges).set({ amountPaid: unpaid.amountDue, status: 'paid' }).where(eq(schema.feeCharges.id, unpaid.id));
      await record({ tenantId: tenant.id, clubId: club.id, direction: 'income', categoryCode: 'fees', amount: unpaid.amountDue, currency: 'BOB', occurredOn: period + '-05', description: 'Pago demo', sourceType: 'fee_payment', sourceId: unpaid.id });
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
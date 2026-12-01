import { and, eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { rosterEntries, athletes, staffMembers, matches, divisions } from '../../db/schema/index.js';
import { inventoryItems } from '../../db/schema/inventory.js';
import { AppError } from '../../lib/errors.js';

type Ctx = { tenantId: string; clubId: string };

export async function baseRoster(ctx: Ctx, q: { divisionId?: string; branch?: string }) {
  const where = [eq(rosterEntries.clubId, ctx.clubId)];
  if (q.divisionId) where.push(eq(rosterEntries.divisionId, q.divisionId));
  const rows = await db.select({ entry: rosterEntries, athlete: athletes, division: divisions }).from(rosterEntries)
    .innerJoin(athletes, eq(rosterEntries.athleteId, athletes.id))
    .innerJoin(divisions, eq(rosterEntries.divisionId, divisions.id))
    .where(and(...where));
  const filtered = q.branch ? rows.filter((r) => r.division.branch === q.branch || r.division.branch === 'mixed') : rows;
  return {
    headers: ['Nombre', 'Documento', 'Nacimiento', 'División', 'Dorsal', 'Estado'],
    rows: filtered.map((r) => [`${r.athlete.firstName} ${r.athlete.lastName}`, r.athlete.documentNumber, r.athlete.birthDate, r.division.name, r.entry.jerseyNumber, r.entry.status]),
  };
}

export async function baseStaff(ctx: Ctx) {
  const rows = await db.select().from(staffMembers).where(eq(staffMembers.clubId, ctx.clubId));
  return {
    headers: ['Nombre', 'Email', 'Teléfono', 'Estado'],
    rows: rows.map((s) => [`${s.firstName} ${s.lastName}`, s.email, s.phone, s.status]),
  };
}

export async function baseCompetitions(ctx: Ctx, q: { seasonId?: string; divisionId?: string }) {
  const where = [eq(matches.clubId, ctx.clubId)];
  if (q.seasonId) where.push(eq(matches.seasonId, q.seasonId));
  if (q.divisionId) where.push(eq(matches.divisionId, q.divisionId));
  const rows = await db.select().from(matches).where(and(...where));
  return {
    headers: ['Jornada', 'Estado', 'Local', 'Visitante', 'GL', 'GV'],
    rows: rows.map((m) => [m.matchday, m.status, m.homeTeamId, m.awayTeamId, m.homeScore, m.awayScore]),
  };
}

export async function baseInventory(ctx: Ctx) {
  const rows = await db.select().from(inventoryItems).where(eq(inventoryItems.clubId, ctx.clubId));
  return {
    headers: ['SKU', 'Nombre', 'Tipo', 'Disponible', 'Prestado', 'Stock mín.'],
    rows: rows.map((i) => [i.sku, i.name, i.kind, i.qtyAvailable, i.qtyOnLoan, i.minStock]),
  };
}
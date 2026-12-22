import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { env } from '../../config/env.js';
import { db } from '../../db/client.js';
import { tenantMemberships, tenants } from '../../db/schema/tenancy.js';
import { users } from '../../db/schema/platform.js';
import { audit } from '../../lib/audit.js';
import { AppError } from '../../lib/errors.js';
import { hashPassword } from '../../lib/crypto.js';
import { pageToOffset, paged, type PaginationQuery } from '../../lib/pagination.js';
import { DEFAULT_STAFF_ROLES } from '../../db/seed-data/roles.js';
import { staffRoles } from '../../db/schema/people.js';
import { clubs, clubModules } from '../../db/schema/clubs.js';
import { financeCategories } from '../../db/schema/finance.js';
import { DEFAULT_FINANCE_CATEGORIES } from '../../db/seed-data/finance.js';

export async function listTenants(query: PaginationQuery & { search?: string; status?: string }) {
  const where = [] as any[];
  if (query.status) where.push(eq(tenants.status, query.status as any));
  if (query.search) {
    const s = `%${query.search}%`;
    where.push(or(ilike(tenants.name, s), ilike(tenants.slug, s)));
  }
  const whereExpr = where.length ? and(...where) : undefined;
  const { limit, offset } = pageToOffset(query);
  const [rows, countRows] = await Promise.all([
    db.select().from(tenants).where(whereExpr).orderBy(desc(tenants.createdAt)).limit(limit).offset(offset),
    db.select({ total: sql<number>`count(*)::int` }).from(tenants).where(whereExpr),
  ]);
  // usage: clubsUsed placeholder until clubs table exists (Phase 2). For Phase 1 = 0.
  const clubCounts = await db.select({ tenantId: clubs.tenantId, total: sql<number>`count(*)::int` }).from(clubs).groupBy(clubs.tenantId);
  const usageMap = new Map(clubCounts.map((r) => [r.tenantId, r.total]));
  const data = rows.map((t) => ({ ...t, usage: { clubsUsed: usageMap.get(t.id) ?? 0 } }));
  return paged(data, countRows[0]?.total ?? 0, query);
}

function validateCurrency(currency: string) {
  if (!/^[A-Z]{3}$/.test(currency)) throw new AppError('VALIDATION_ERROR', 400, 'Invalid currency');
}
function validateTimezone(tz: string) {
  try { Intl.DateTimeFormat(undefined, { timeZone: tz }); } catch { throw new AppError('VALIDATION_ERROR', 400, 'Invalid timezone'); }
}

export async function createTenant(input: any, actorUserId: string, ip?: string | null) {
  validateCurrency(input.currency ?? env.DEFAULT_CURRENCY);
  validateTimezone(input.timezone ?? env.DEFAULT_TIMEZONE);

  return db.transaction(async (tx) => {
    if ((input.clubModuleLimits ?? []).length > input.maxClubs) throw new AppError('QUOTA_EXCEEDED', 422, 'More club module limits than maxClubs');
    const slugExists = await tx.query.tenants.findFirst({ where: eq(tenants.slug, input.slug) });
    if (slugExists) throw new AppError('SLUG_TAKEN', 409, 'Tenant slug already exists');
    const email = input.owner.email.toLowerCase();
    let owner = await tx.query.users.findFirst({ where: eq(users.email, email) });
    if (!owner) {
      const passwordHash = input.owner.password ? await hashPassword(input.owner.password) : null;
      const [created] = await tx.insert(users).values({
        email, fullName: input.owner.fullName, passwordHash, isActive: true, isPlatformAdmin: false,
      }).returning();
      owner = created;
    }
    const [tenant] = await tx.insert(tenants).values({
      name: input.name,
      slug: input.slug,
      maxClubs: input.maxClubs,
      maxModulesPerClub: input.maxModulesPerClub,
      clubModuleLimits: input.clubModuleLimits ?? [],
      currency: (input.currency ?? env.DEFAULT_CURRENCY).toUpperCase(),
      timezone: input.timezone ?? env.DEFAULT_TIMEZONE,
      locale: input.locale ?? env.DEFAULT_LOCALE,
      contactEmail: input.contactEmail ?? null,
      createdBy: actorUserId,
      status: 'active',
    }).returning();

    const existingMembership = await tx.query.tenantMemberships.findFirst({
      where: and(eq(tenantMemberships.tenantId, tenant.id), eq(tenantMemberships.userId, owner.id)),
    });
if (!existingMembership) {
      await tx.insert(tenantMemberships).values({ tenantId: tenant.id, userId: owner.id, role: 'owner', isActive: true });
    }

    await tx.insert(staffRoles).values(DEFAULT_STAFF_ROLES.map((r) => ({
      tenantId: tenant.id, code: r.code, name: r.name, permissions: r.permissions, isSystem: true,
    })));

    await tx.insert(financeCategories).values(DEFAULT_FINANCE_CATEGORIES.map((c) => ({
      tenantId: tenant.id, direction: c.direction, code: c.code, name: c.name, isSystem: true,
    })));

    await audit({ tenantId: tenant.id, actorType: 'user', actorUserId, action: 'platform.tenant.create', entityType: 'tenant', entityId: tenant.id, after: { tenant, ownerId: owner.id }, ip: ip ?? null }, tx);
    return { tenant, owner: { id: owner.id, email: owner.email, fullName: owner.fullName } };
  });
}

export async function getTenant(id: string) {
  const tenant = await db.query.tenants.findFirst({ where: eq(tenants.id, id) });
  if (!tenant) throw new AppError('NOT_FOUND', 404, 'Tenant not found');
  const admins = await db.select({
    id: users.id, email: users.email, fullName: users.fullName, role: tenantMemberships.role, isActive: tenantMemberships.isActive,
  }).from(tenantMemberships).innerJoin(users, eq(tenantMemberships.userId, users.id))
    .where(eq(tenantMemberships.tenantId, id));
  const clubList = await db.select({ id: clubs.id, name: clubs.name, slug: clubs.slug, status: clubs.status })
    .from(clubs).where(eq(clubs.tenantId, id));
  const moduleRows = await db.select({ clubId: clubModules.clubId, module: clubModules.module })
    .from(clubModules).where(eq(clubModules.tenantId, id));
  const modulesByClub = new Map<string, string[]>();
  for (const m of moduleRows) {
    const arr = modulesByClub.get(m.clubId) ?? [];
    arr.push(m.module);
    modulesByClub.set(m.clubId, arr);
  }
  const tenantClubs = clubList.map((c) => ({ ...c, modules: modulesByClub.get(c.id) ?? [] }));
  return { tenant, usage: { clubsUsed: clubList.length, clubs: tenantClubs }, admins };
}

export async function patchTenant(id: string, input: any, actorUserId: string, ip?: string | null) {
  const current = await db.query.tenants.findFirst({ where: eq(tenants.id, id) });
  if (!current) throw new AppError('NOT_FOUND', 404, 'Tenant not found');
  const updated = await db.transaction(async (tx) => {
    await tx.select().from(tenants).where(eq(tenants.id, id)).for('update');
    if (input.maxClubs !== undefined) {
      const used = await tx.select({ total: sql<number>`count(*)::int` }).from(clubs).where(and(eq(clubs.tenantId, id), eq(clubs.status, 'active')));
      if (input.maxClubs < (used[0]?.total ?? 0)) {
        throw new AppError('QUOTA_BELOW_USAGE', 409, 'maxClubs below current usage', { field: 'maxClubs', requested: input.maxClubs, used: used[0]?.total ?? 0 });
      }
    }
    if (input.maxModulesPerClub !== undefined) {
      const clubRows = await tx.select({ id: clubs.id }).from(clubs).where(eq(clubs.tenantId, id));
      const offenders: any[] = [];
      for (const c of clubRows) {
        const mods = await tx.select({ total: sql<number>`count(*)::int` }).from(clubModules).where(eq(clubModules.clubId, c.id));
        if ((mods[0]?.total ?? 0) > input.maxModulesPerClub) offenders.push({ clubId: c.id, used: mods[0]?.total ?? 0 });
      }
      if (offenders.length) {
        throw new AppError('QUOTA_BELOW_USAGE', 409, 'maxModulesPerClub below current usage', { field: 'maxModulesPerClub', requested: input.maxModulesPerClub, used: Math.max(...offenders.map((o) => o.used)), clubs: offenders });
      }
    }
    const [row] = await tx.update(tenants).set({ ...input, updatedAt: new Date() }).where(eq(tenants.id, id)).returning();
    return row;
  });
  await audit({ tenantId: id, actorType: 'user', actorUserId, action: 'platform.tenant.update', entityType: 'tenant', entityId: id, before: current, after: updated, ip: ip ?? null });
  return updated;
}

export async function extendTenantLicense(tenantId: string, days: number, actorUserId: string, ip?: string | null) {
  return db.transaction(async (tx) => {
    const current = await tx.query.tenants.findFirst({ where: eq(tenants.id, tenantId) });
    if (!current) throw new AppError('NOT_FOUND', 404, 'Tenant not found');
    const now = new Date();
    const currentExpiry = current.licenseExpiresAt ? new Date(current.licenseExpiresAt) : null;
    const base = currentExpiry && currentExpiry > now ? currentExpiry : now;
    const expiresAt = new Date(base.getTime() + days * 86400000);
    const [updated] = await tx.update(tenants).set({ licenseExpiresAt: expiresAt, updatedAt: new Date() }).where(eq(tenants.id, tenantId)).returning();
    await audit({ tenantId, actorType: 'user', actorUserId, action: 'platform.tenant.license.extend', entityType: 'tenant', entityId: tenantId, before: { licenseExpiresAt: current.licenseExpiresAt }, after: { licenseExpiresAt: expiresAt, days }, ip: ip ?? null }, tx);
    return updated;
  });
}

export async function setClubModules(tenantId: string, clubId: string, modules: string[], actorUserId: string, ip?: string | null) {
  return db.transaction(async (tx) => {
    const tenant = await tx.query.tenants.findFirst({ where: eq(tenants.id, tenantId) });
    if (!tenant) throw new AppError('NOT_FOUND', 404, 'Tenant not found');
    const club = await tx.query.clubs.findFirst({ where: and(eq(clubs.id, clubId), eq(clubs.tenantId, tenantId)) });
    if (!club) throw new AppError('NOT_FOUND', 404, 'Club not found');
    const allowed = new Set(['attendance', 'finance', 'history']);
    const invalid = modules.filter((m) => !allowed.has(m));
    if (invalid.length) throw new AppError('INVALID_MODULE', 422, `Módulos inválidos: ${invalid.join(', ')}`);
    if (modules.length > tenant.maxModulesPerClub) throw new AppError('QUOTA_EXCEEDED', 422, `El club ya tiene ${modules.length} módulos y el máximo es ${tenant.maxModulesPerClub}`);
    await tx.delete(clubModules).where(eq(clubModules.clubId, clubId));
    if (modules.length) {
      await tx.insert(clubModules).values(modules.map((module) => ({ tenantId, clubId, module: module as any })));
    }
    await audit({ tenantId, actorType: 'user', actorUserId, action: 'platform.tenant.club.modules.update', entityType: 'club', entityId: clubId, before: { modules }, after: { modules }, ip: ip ?? null }, tx);
    return { clubId, modules };
  });
}

export async function addAdmin(tenantId: string, input: any, actorUserId: string, ip?: string | null) {
  return db.transaction(async (tx) => {
    const tenant = await tx.query.tenants.findFirst({ where: eq(tenants.id, tenantId) });
    if (!tenant) throw new AppError('NOT_FOUND', 404, 'Tenant not found');
    const email = input.email.toLowerCase();
    let user = await tx.query.users.findFirst({ where: eq(users.email, email) });
    if (!user) {
      const passwordHash = input.password ? await hashPassword(input.password) : null;
      const [created] = await tx.insert(users).values({ email, fullName: input.fullName, passwordHash, isActive: true }).returning();
      user = created;
    }
    const existing = await tx.query.tenantMemberships.findFirst({ where: and(eq(tenantMemberships.tenantId, tenantId), eq(tenantMemberships.userId, user.id)) });
    if (existing) throw new AppError('ALREADY_MEMBER', 409, 'User is already a tenant member');
    const [membership] = await tx.insert(tenantMemberships).values({ tenantId, userId: user.id, role: input.role, isActive: true }).returning();
    await audit({ tenantId, actorType: 'user', actorUserId, action: 'platform.tenant.admin.add', entityType: 'tenant_membership', entityId: membership.id, after: membership, ip: ip ?? null }, tx);
    return membership;
  });
}

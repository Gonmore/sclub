import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { and, eq, isNull, or, gte } from 'drizzle-orm';
import { db } from '../db/client.js';
import { clubs, clubModules, divisions, staffAssignments, staffMembers, staffRoles } from '../db/schema/index.js';
import { tenants, tenantMemberships } from '../db/schema/index.js';
import { AppError } from '../lib/errors.js';
import { ALL_PERMISSIONS, CLUB_WIDE_PERMISSIONS, type Permission } from '../lib/permissions.js';

export type ClubCtx = {
  tenantId: string;
  clubId: string;
  userId: string;
  isTenantAdmin: boolean;
  isClubAdmin: boolean;
  perms: Map<string, Set<Permission>>;
  allowedDivisions: Set<string> | null;
};

declare module 'fastify' {
  interface FastifyRequest {
    ctx?: ClubCtx;
  }
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function clubContext(req: FastifyRequest, _reply: FastifyReply) {
  const clubId = (req.params as any)?.clubId;
  if (!clubId) throw new AppError('NOT_FOUND', 404, 'Club not found');
  const club = await db.query.clubs.findFirst({ where: eq(clubs.id, clubId) });
  if (!club) throw new AppError('NOT_FOUND', 404, 'Club not found');
  const tenant = await db.query.tenants.findFirst({ where: eq(tenants.id, club.tenantId) });
  if (!tenant) throw new AppError('NOT_FOUND', 404, 'Club not found');
  if (tenant.status !== 'active') throw new AppError('TENANT_SUSPENDED', 403, 'Tenant is suspended');

  const userId = req.authUser!.id;
  const membership = await db.query.tenantMemberships.findFirst({
    where: and(eq(tenantMemberships.tenantId, tenant.id), eq(tenantMemberships.userId, userId)),
  });
  const isTenantAdmin = (!!membership && (membership.role === 'owner' || membership.role === 'admin') && membership.isActive) || !!req.authUser!.isPlatformAdmin;
  if (!membership && !req.authUser!.isPlatformAdmin) {
    throw new AppError('NOT_FOUND', 404, 'Club not found');
  }

  const perms = new Map<string, Set<Permission>>();
  let isClubAdmin = false;

  const staff = await db.select().from(staffMembers).where(and(eq(staffMembers.clubId, clubId), eq(staffMembers.userId, userId)));
  for (const s of staff) {
    if (s.status !== 'active') continue;
    if (s.isClubAdmin) { isClubAdmin = true; break; }
    const assignments = await db.select({ roleId: staffAssignments.staffRoleId, divisionId: staffAssignments.divisionId })
      .from(staffAssignments)
      .where(and(
        eq(staffAssignments.staffMemberId, s.id),
        or(isNull(staffAssignments.endsOn), gte(staffAssignments.endsOn, today())),
      ));
    for (const a of assignments) {
      const role = await db.query.staffRoles.findFirst({ where: eq(staffRoles.id, a.roleId) });
      if (!role) continue;
      for (const p of role.permissions) {
        if (!ALL_PERMISSIONS.includes(p as Permission)) continue;
        const key = a.divisionId;
        if (!perms.has(key)) perms.set(key, new Set());
        perms.get(key)!.add(p as Permission);
        if (CLUB_WIDE_PERMISSIONS.includes(p as Permission)) {
          if (!perms.has('*')) perms.set('*', new Set());
          perms.get('*')!.add(p as Permission);
        }
      }
    }
  }

  let allowedDivisions: Set<string> | null = null;
  if (!isTenantAdmin && !isClubAdmin) {
    allowedDivisions = new Set<string>();
    for (const [k, v] of perms) if (k !== '*' && v.size > 0) allowedDivisions.add(k);
  }

  req.ctx = { tenantId: tenant.id, clubId, userId, isTenantAdmin, isClubAdmin, perms, allowedDivisions };
}

export function requirePermission(perm: Permission) {
  return async (req: FastifyRequest, _reply: FastifyReply) => {
    const ctx = req.ctx;
    if (!ctx) throw new AppError('FORBIDDEN', 403, 'Forbidden');
    if (ctx.isTenantAdmin || ctx.isClubAdmin) return;
    if (ctx.perms.get('*')?.has(perm)) return;
    for (const [, set] of ctx.perms) if (set.has(perm)) return;
    throw new AppError('FORBIDDEN', 403, `Missing permission: ${perm}`);
  };
}

function divisionFromRequest(req: FastifyRequest): string | undefined {
  const body: any = req.body;
  const query: any = req.query;
  if (typeof body?.divisionId === 'string') return body.divisionId;
  if (typeof body?.roster?.divisionId === 'string') return body.roster.divisionId;
  if (typeof query?.divisionId === 'string') return query.divisionId;
  return undefined;
}

export function requireDivisionPermission(perm: Permission) {
  return async (req: FastifyRequest, _reply: FastifyReply) => {
    const ctx = req.ctx;
    if (!ctx) throw new AppError('FORBIDDEN', 403, 'Forbidden');
    if (ctx.isTenantAdmin || ctx.isClubAdmin) return;
    const divisionId = divisionFromRequest(req);
    if (!divisionId) throw new AppError('DIVISION_REQUIRED', 422, 'Division is required');
    if (ctx.perms.get('*')?.has(perm)) return;
    if (ctx.perms.get(divisionId)?.has(perm)) return;
    throw new AppError('FORBIDDEN', 403, `Missing permission: ${perm} in division`);
  };
}

export function requireDivisionPermissions(perm: Permission, getIds: (req: FastifyRequest) => string[]) {
  return async (req: FastifyRequest, _reply: FastifyReply) => {
    const ctx = req.ctx;
    if (!ctx) throw new AppError('FORBIDDEN', 403, 'Forbidden');
    if (ctx.isTenantAdmin || ctx.isClubAdmin) return;
    const ids = getIds(req);
    if (!ids.length) throw new AppError('DIVISION_REQUIRED', 422, 'Division is required');
    if (ctx.perms.get('*')?.has(perm)) return;
    const ok = ids.every((id) => ctx.perms.get(id)?.has(perm));
    if (!ok) throw new AppError('FORBIDDEN', 403, `Missing permission: ${perm} in all divisions`);
  };
}

export function requireModule(code: 'attendance' | 'finance' | 'history') {
  return async (req: FastifyRequest, _reply: FastifyReply) => {
    const ctx = req.ctx;
    if (!ctx) throw new AppError('FORBIDDEN', 403, 'Forbidden');
    if (ctx.isTenantAdmin) return;
    const row = await db.query.clubModules.findFirst({ where: and(eq(clubModules.clubId, ctx.clubId), eq(clubModules.module, code)) });
    if (!row) throw new AppError('MODULE_NOT_ENABLED', 403, `Module ${code} is not enabled`);
  };
}

export function requireClubAdmin(req: FastifyRequest, _reply: FastifyReply) {
  if (!req.ctx?.isClubAdmin && !req.ctx?.isTenantAdmin) throw new AppError('FORBIDDEN', 403, 'Club admin required');
}

export async function requireTenantAdmin(req: FastifyRequest, _reply: FastifyReply) {
  if (!req.ctx?.isTenantAdmin && !req.authUser?.isPlatformAdmin) throw new AppError('FORBIDDEN', 403, 'Tenant admin required');
}

export const tenantContextPlugin: FastifyPluginAsync = async () => {};

export async function loadTenant(tenantId: string) {
  const tenant = await db.query.tenants.findFirst({ where: eq(tenants.id, tenantId) });
  if (!tenant) throw new AppError('NOT_FOUND', 404, 'Tenant not found');
  return tenant;
}

export async function assertTenantAdmin(req: FastifyRequest, tenantId: string) {
  if (req.authUser?.isPlatformAdmin) return;
  const m = await db.query.tenantMemberships.findFirst({
    where: and(eq(tenantMemberships.tenantId, tenantId), eq(tenantMemberships.userId, req.authUser!.id)),
  });
  if (!m || !m.isActive || (m.role !== 'owner' && m.role !== 'admin')) {
    throw new AppError('FORBIDDEN', 403, 'Tenant admin required');
  }
}
import type { FastifyPluginAsync } from 'fastify';
import { and, eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { tenantMemberships, tenants, clubs, clubModules, divisions, staffMembers, staffAssignments, staffRoles, files } from '../../db/schema/index.js';
import { presignGet } from '../../lib/s3.js';
import { authenticate } from '../../plugins/auth.js';
import { ALL_PERMISSIONS, type Permission } from '../../lib/permissions.js';

export const meRoutes: FastifyPluginAsync = async (app) => {
  app.get('/', { preHandler: [authenticate] }, async (req) => {
    const user = req.authUser!;
    const memberships = await db.select({
      tenantId: tenantMemberships.tenantId, role: tenantMemberships.role, isActive: tenantMemberships.isActive,
      tenantName: tenants.name, tenantStatus: tenants.status,
    }).from(tenantMemberships).innerJoin(tenants, eq(tenantMemberships.tenantId, tenants.id))
      .where(eq(tenantMemberships.userId, user.id));
    return {
      user: { id: user.id, email: user.email, fullName: user.fullName, isPlatformAdmin: user.isPlatformAdmin, mustChangePassword: user.mustChangePassword, isActive: user.isActive },
      isPlatformAdmin: user.isPlatformAdmin,
      mustChangePassword: user.mustChangePassword,
      memberships: memberships.filter((m) => m.isActive).map((m) => ({ tenantId: m.tenantId, tenantName: m.tenantName, role: m.role, status: m.tenantStatus })),
    };
  });

  app.get('/context', { preHandler: [authenticate] }, async (req) => {
    const user = req.authUser!;
    const memberships = await db.select().from(tenantMemberships).where(and(eq(tenantMemberships.userId, user.id), eq(tenantMemberships.isActive, true)));
    const out: any[] = [];
    for (const m of memberships) {
      const tenant = await db.query.tenants.findFirst({ where: eq(tenants.id, m.tenantId) });
      if (!tenant) continue;
      const clubRows = await db.select().from(clubs).where(eq(clubs.tenantId, m.tenantId));
      const clubOut: any[] = [];
      for (const c of clubRows) {
        const mods = await db.select().from(clubModules).where(eq(clubModules.clubId, c.id));
        const divs = await db.select().from(divisions).where(eq(divisions.clubId, c.id));
        const staff = await db.select().from(staffMembers).where(and(eq(staffMembers.clubId, c.id), eq(staffMembers.userId, user.id)));
        let isClubAdmin = false;
        const clubPerms = new Set<Permission>();
        const divPerms: any[] = [];
        for (const s of staff) {
          if (s.status !== 'active') continue;
          if (s.isClubAdmin) isClubAdmin = true;
          const assigns = await db.select().from(staffAssignments).where(eq(staffAssignments.staffMemberId, s.id));
          for (const a of assigns) {
            if (a.endsOn && a.endsOn < new Date().toISOString().slice(0, 10)) continue;
            const role = await db.query.staffRoles.findFirst({ where: eq(staffRoles.id, a.staffRoleId) });
            if (!role) continue;
            for (const p of role.permissions) if (ALL_PERMISSIONS.includes(p as Permission)) clubPerms.add(p as Permission);
            divPerms.push({ divisionId: a.divisionId, perms: role.permissions });
          }
        }
        let logoUrl: string | null = null;
        if (c.logoFileId) { const f = await db.query.files.findFirst({ where: eq(files.id, c.logoFileId) }); if (f) logoUrl = await presignGet(f.bucket, f.objectKey); }
        clubOut.push({
          id: c.id, name: c.name, slug: c.slug, logoUrl, primaryColor: c.primaryColor, secondaryColor: c.secondaryColor, city: c.city, discipline: c.disciplineId,
          modules: mods.map((x) => x.module), isClubAdmin,
          clubPerms: [...clubPerms],
          divisions: divs.filter((d) => d.isActive).map((d) => ({ id: d.id, name: d.name, branch: d.branch, kind: d.kind, birthYearFrom: d.birthYearFrom, birthYearTo: d.birthYearTo, isPaid: d.isPaid, monthlyFee: d.monthlyFee, perms: (divPerms.find((x) => x.divisionId === d.id)?.perms ?? []) })),
        });
      }
      out.push({ id: tenant.id, name: tenant.name, slug: tenant.slug, role: m.role, status: tenant.status, locale: tenant.locale, currency: tenant.currency, timezone: tenant.timezone, clubs: clubOut });
    }
    return { tenants: out };
  });
};
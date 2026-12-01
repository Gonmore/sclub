import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { tenantMemberships, tenants } from '../../db/schema/index.js';
import { users } from '../../db/schema/index.js';
import { authenticate } from '../../plugins/auth.js';
import { assertTenantAdmin, loadTenant } from '../../plugins/tenant-context.js';
import { AppError } from '../../lib/errors.js';
import { audit } from '../../lib/audit.js';

export const tenantMembersRoutes: FastifyPluginAsync = async (app) => {
  app.get('/', { preHandler: [authenticate] }, async (req) => {
    const { tenantId } = z.object({ tenantId: z.string().uuid() }).parse(req.params);
    await loadTenant(tenantId);
    await assertTenantAdmin(req, tenantId);
    return db.select({
      id: tenantMemberships.id, userId: users.id, email: users.email, fullName: users.fullName,
      role: tenantMemberships.role, isActive: tenantMemberships.isActive,
    }).from(tenantMemberships).innerJoin(users, eq(tenantMemberships.userId, users.id)).where(eq(tenantMemberships.tenantId, tenantId));
  });

  app.post('/', { preHandler: [authenticate] }, async (req, reply) => {
    const { tenantId } = z.object({ tenantId: z.string().uuid() }).parse(req.params);
    await loadTenant(tenantId);
    await assertTenantAdmin(req, tenantId);
    const body = z.object({ email: z.string().email(), fullName: z.string().min(2).max(160), role: z.enum(['owner', 'admin', 'member']), password: z.string().min(8).optional() }).parse(req.body);
    const email = body.email.toLowerCase();
    let user = await db.query.users.findFirst({ where: eq(users.email, email) });
    if (!user) {
      const { hashPassword } = await import('../../lib/crypto.js');
      const passwordHash = body.password ? await hashPassword(body.password) : null;
      [user] = await db.insert(users).values({ email, fullName: body.fullName, passwordHash, isActive: true }).returning();
    }
    const existing = await db.query.tenantMemberships.findFirst({ where: and(eq(tenantMemberships.tenantId, tenantId), eq(tenantMemberships.userId, user.id)) });
    if (existing) throw new AppError('ALREADY_MEMBER', 409, 'Already a member');
    const [membership] = await db.insert(tenantMemberships).values({ tenantId, userId: user.id, role: body.role, isActive: true }).returning();
    await audit({ tenantId, actorType: 'user', actorUserId: req.authUser!.id, action: 'tenant.member.add', entityType: 'tenant_membership', entityId: membership.id, after: membership, ip: req.ip });
    return reply.status(201).send(membership);
  });

  app.patch('/:id', { preHandler: [authenticate] }, async (req) => {
    const { tenantId } = z.object({ tenantId: z.string().uuid() }).parse(req.params);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    await assertTenantAdmin(req, tenantId);
    const body = z.object({ role: z.enum(['owner', 'admin', 'member']).optional(), isActive: z.boolean().optional() }).parse(req.body);
    if (body.role === 'owner' || body.isActive === false) {
      const owners = await db.select({ id: tenantMemberships.id }).from(tenantMemberships).where(and(eq(tenantMemberships.tenantId, tenantId), eq(tenantMemberships.role, 'owner'), eq(tenantMemberships.isActive, true)));
      const target = await db.query.tenantMemberships.findFirst({ where: and(eq(tenantMemberships.tenantId, tenantId), eq(tenantMemberships.id, id)) });
      if (target?.role === 'owner' && owners.length <= 1) throw new AppError('LAST_OWNER', 422, 'Cannot remove the last owner');
    }
    const [updated] = await db.update(tenantMemberships).set({ ...body, updatedAt: new Date() }).where(and(eq(tenantMemberships.id, id), eq(tenantMemberships.tenantId, tenantId))).returning();
    if (!updated) throw new AppError('NOT_FOUND', 404, 'Membership not found');
    return updated;
  });
};
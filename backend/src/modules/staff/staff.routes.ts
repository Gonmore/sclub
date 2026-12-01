import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { staffRoles, staffMembers, staffAssignments, divisions } from '../../db/schema/index.js';
import { authenticate } from '../../plugins/auth.js';
import { assertTenantAdmin, clubContext, loadTenant, requirePermission } from '../../plugins/tenant-context.js';
import { AppError } from '../../lib/errors.js';
import { ALL_PERMISSIONS, isPermission } from '../../lib/permissions.js';
import { audit } from '../../lib/audit.js';

const roleSchema = z.object({
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(80),
  permissions: z.array(z.string()).default([]),
});

export const staffRolesRoutes: FastifyPluginAsync = async (app) => {
  app.get('/', { preHandler: [authenticate] }, async (req) => {
    const { tenantId } = z.object({ tenantId: z.string().uuid() }).parse(req.params);
    await loadTenant(tenantId);
    return db.select().from(staffRoles).where(eq(staffRoles.tenantId, tenantId));
  });

  app.post('/', { preHandler: [authenticate] }, async (req, reply) => {
    const { tenantId } = z.object({ tenantId: z.string().uuid() }).parse(req.params);
    await loadTenant(tenantId);
    await assertTenantAdmin(req, tenantId);
    const body = roleSchema.parse(req.body);
    for (const p of body.permissions) if (!isPermission(p)) throw new AppError('UNKNOWN_PERMISSION', 422, `Unknown permission: ${p}`);
    const dup = await db.query.staffRoles.findFirst({ where: and(eq(staffRoles.tenantId, tenantId), eq(staffRoles.code, body.code)) });
    if (dup) throw new AppError('ROLE_EXISTS', 409, 'Role code already exists');
    const [created] = await db.insert(staffRoles).values({ tenantId, ...body }).returning();
    return reply.status(201).send(created);
  });

  app.patch('/:id', { preHandler: [authenticate] }, async (req) => {
    const { tenantId } = z.object({ tenantId: z.string().uuid() }).parse(req.params);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    await assertTenantAdmin(req, tenantId);
    const body = roleSchema.partial().parse(req.body);
    if (body.permissions) for (const p of body.permissions) if (!isPermission(p)) throw new AppError('UNKNOWN_PERMISSION', 422, `Unknown permission: ${p}`);
    const [updated] = await db.update(staffRoles).set({ ...body, updatedAt: new Date() }).where(and(eq(staffRoles.id, id), eq(staffRoles.tenantId, tenantId))).returning();
    if (!updated) throw new AppError('NOT_FOUND', 404, 'Role not found');
    return updated;
  });

  app.delete('/:id', { preHandler: [authenticate] }, async (req, reply) => {
    const { tenantId } = z.object({ tenantId: z.string().uuid() }).parse(req.params);
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    await assertTenantAdmin(req, tenantId);
    const inUse = await db.select({ id: staffAssignments.id }).from(staffAssignments).where(eq(staffAssignments.staffRoleId, id)).limit(1);
    if (inUse.length) throw new AppError('ROLE_IN_USE', 409, 'Role is in use');
    await db.delete(staffRoles).where(and(eq(staffRoles.id, id), eq(staffRoles.tenantId, tenantId)));
    return reply.status(204).send();
  });
};

const assignmentSchema = z.object({
  divisionId: z.string().uuid(),
  staffRoleId: z.string().uuid(),
  startsOn: z.string(),
  isHead: z.boolean().optional(),
});

const createStaffSchema = z.object({
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  email: z.string().email(),
  phone: z.string().max(30).optional(),
  documentNumber: z.string().max(40).optional(),
  licenseInfo: z.string().optional(),
  photoFileId: z.string().uuid().optional(),
  isClubAdmin: z.boolean().optional(),
  assignments: z.array(assignmentSchema).default([]),
});

export const staffRoutes: FastifyPluginAsync = async (app) => {
  app.get('/', { preHandler: [authenticate, clubContext, requirePermission('staff.read')] }, async (req) => {
    const ctx = req.ctx!;
    const rows = await db.select().from(staffMembers).where(eq(staffMembers.clubId, ctx.clubId));
    const assignments = await db.select().from(staffAssignments).where(eq(staffAssignments.tenantId, ctx.tenantId));
    const mapped = rows.map((s) => ({ ...s, assignments: assignments.filter((a) => a.staffMemberId === s.id) }));
    if (!ctx.allowedDivisions) return mapped;
    return mapped.filter((s) => s.isClubAdmin || s.assignments.some((a) => ctx.allowedDivisions!.has(a.divisionId)));
  });

  app.post('/', { preHandler: [authenticate, clubContext, requirePermission('staff.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const body = createStaffSchema.parse(req.body);
    const dup = await db.query.staffMembers.findFirst({ where: and(eq(staffMembers.clubId, ctx.clubId), eq(staffMembers.email, body.email.toLowerCase())) });
    if (dup) throw new AppError('STAFF_EMAIL_EXISTS', 409, 'Staff email already exists in this club');
    const result = await db.transaction(async (tx) => {
      const [member] = await tx.insert(staffMembers).values({
        tenantId: ctx.tenantId, clubId: ctx.clubId, firstName: body.firstName, lastName: body.lastName,
        email: body.email.toLowerCase(), phone: body.phone ?? null, documentNumber: body.documentNumber ?? null,
        licenseInfo: body.licenseInfo ?? null, photoFileId: body.photoFileId ?? null, isClubAdmin: body.isClubAdmin ?? false,
      }).returning();
      for (const a of body.assignments) {
        const [div] = await tx.select().from(divisions).where(and(eq(divisions.id, a.divisionId), eq(divisions.clubId, ctx.clubId)));
        if (!div) throw new AppError('DIVISION_NOT_IN_CLUB', 422, 'Division not in club');
        if (a.isHead) {
          const head = await tx.select({ id: staffAssignments.id }).from(staffAssignments).where(and(
            eq(staffAssignments.divisionId, a.divisionId), eq(staffAssignments.staffRoleId, a.staffRoleId),
            eq(staffAssignments.isHead, true), isNull(staffAssignments.endsOn),
          ));
          if (head.length) throw new AppError('HEAD_ALREADY_ASSIGNED', 409, 'Head already assigned');
        }
        await tx.insert(staffAssignments).values({ tenantId: ctx.tenantId, staffMemberId: member.id, divisionId: a.divisionId, staffRoleId: a.staffRoleId, startsOn: a.startsOn, isHead: a.isHead ?? false });
      }
      await audit({ tenantId: ctx.tenantId, clubId: ctx.clubId, actorType: 'user', actorUserId: req.authUser!.id, action: 'staff.create', entityType: 'staff_member', entityId: member.id, after: member, ip: req.ip }, tx);
      return member;
    });
    return reply.status(201).send(result);
  });

  app.patch('/:id', { preHandler: [authenticate, clubContext, requirePermission('staff.write')] }, async (req) => {
    const ctx = req.ctx!;
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = createStaffSchema.partial().parse(req.body);
    const [updated] = await db.update(staffMembers).set({ ...body, updatedAt: new Date() }).where(and(eq(staffMembers.id, id), eq(staffMembers.clubId, ctx.clubId))).returning();
    if (!updated) throw new AppError('NOT_FOUND', 404, 'Staff not found');
    return updated;
  });

  app.post('/:id/deactivate', { preHandler: [authenticate, clubContext, requirePermission('staff.write')] }, async (req) => {
    const ctx = req.ctx!;
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    if (id === req.authUser!.id) throw new AppError('CANNOT_DEACTIVATE_SELF', 422, 'Cannot deactivate yourself');
    const [updated] = await db.update(staffMembers).set({ status: 'inactive', updatedAt: new Date() }).where(and(eq(staffMembers.id, id), eq(staffMembers.clubId, ctx.clubId))).returning();
    if (!updated) throw new AppError('NOT_FOUND', 404, 'Staff not found');
    return updated;
  });

  app.post('/:id/assignments', { preHandler: [authenticate, clubContext, requirePermission('staff.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = assignmentSchema.parse(req.body);
    const [div] = await db.select().from(divisions).where(and(eq(divisions.id, body.divisionId), eq(divisions.clubId, ctx.clubId)));
    if (!div) throw new AppError('DIVISION_NOT_IN_CLUB', 422, 'Division not in club');
    const dup = await db.query.staffAssignments.findFirst({ where: and(eq(staffAssignments.staffMemberId, id), eq(staffAssignments.divisionId, body.divisionId), eq(staffAssignments.staffRoleId, body.staffRoleId), isNull(staffAssignments.endsOn)) });
    if (dup) throw new AppError('ASSIGNMENT_EXISTS', 409, 'Assignment already exists');
    const [created] = await db.insert(staffAssignments).values({ tenantId: ctx.tenantId, staffMemberId: id, divisionId: body.divisionId, staffRoleId: body.staffRoleId, startsOn: body.startsOn, isHead: body.isHead ?? false }).returning();
    return reply.status(201).send(created);
  });

  app.patch('/assignments/:aid', { preHandler: [authenticate, clubContext, requirePermission('staff.write')] }, async (req) => {
    const ctx = req.ctx!;
    const { aid } = z.object({ aid: z.string().uuid() }).parse(req.params);
    const body = z.object({ endsOn: z.string() }).parse(req.body);
    const [updated] = await db.update(staffAssignments).set({ endsOn: body.endsOn, updatedAt: new Date() }).where(and(eq(staffAssignments.id, aid), eq(staffAssignments.tenantId, ctx.tenantId))).returning();
    if (!updated) throw new AppError('NOT_FOUND', 404, 'Assignment not found');
    return updated;
  });
};
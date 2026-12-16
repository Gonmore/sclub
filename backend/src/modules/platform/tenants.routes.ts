import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { authenticate, requirePlatformAdmin } from '../../plugins/auth.js';
import { paginationQuerySchema } from '../../lib/pagination.js';
import { AppError } from '../../lib/errors.js';
import { addAdminSchema, createTenantSchema, extendLicenseSchema, patchTenantSchema, setClubModulesSchema } from './tenants.schemas.js';
import * as svc from './tenants.service.js';

export const platformTenantsRoutes: FastifyPluginAsync = async (app) => {
  app.get('/', { preHandler: [authenticate, requirePlatformAdmin] }, async (req) => {
    const q = paginationQuerySchema.extend({ search: z.string().optional(), status: z.string().optional() }).parse(req.query);
    return svc.listTenants(q);
  });

  app.post('/', { preHandler: [authenticate, requirePlatformAdmin] }, async (req, reply) => {
    let body: any;
    try { body = createTenantSchema.parse(req.body); }
    catch (e: any) {
      const issues = Array.isArray(e?.issues) ? e.issues : [];
      const msg = issues.length ? `Datos inválidos: ${issues.map((i: any) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ')}` : 'Datos inválidos';
      throw new AppError('VALIDATION_ERROR', 422, msg);
    }
    try {
      const result = await svc.createTenant(body, req.authUser!.id, req.ip);
      return reply.status(201).send(result);
    } catch (e: any) {
      if (e?.statusCode && e.statusCode >= 400 && e.statusCode < 500) throw e;
      throw new AppError('TENANT_CREATE_FAILED', 422, `No se pudo crear el tenant: ${e?.message ?? 'error desconocido'}`);
    }
  });

  app.get('/:id', { preHandler: [authenticate, requirePlatformAdmin] }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    return svc.getTenant(id);
  });

  app.patch('/:id', { preHandler: [authenticate, requirePlatformAdmin] }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = patchTenantSchema.parse(req.body);
    return svc.patchTenant(id, body, req.authUser!.id, req.ip);
  });

  app.post('/:id/license', { preHandler: [authenticate, requirePlatformAdmin] }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = extendLicenseSchema.parse(req.body);
    const result = await svc.extendTenantLicense(id, body.days, req.authUser!.id, req.ip);
    return reply.status(200).send(result);
  });

  app.patch('/:id/clubs/:clubId/modules', { preHandler: [authenticate, requirePlatformAdmin] }, async (req, reply) => {
    const { id, clubId } = z.object({ id: z.string().uuid(), clubId: z.string().uuid() }).parse(req.params);
    const body = setClubModulesSchema.parse(req.body);
    const result = await svc.setClubModules(id, clubId, body.modules, req.authUser!.id, req.ip);
    return reply.status(200).send(result);
  });

  app.post('/:id/admins', { preHandler: [authenticate, requirePlatformAdmin] }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = addAdminSchema.parse(req.body);
    const membership = await svc.addAdmin(id, body, req.authUser!.id, req.ip);
    return reply.status(201).send(membership);
  });
};

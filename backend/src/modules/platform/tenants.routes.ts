import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { authenticate, requirePlatformAdmin } from '../../plugins/auth.js';
import { paginationQuerySchema } from '../../lib/pagination.js';
import { addAdminSchema, createTenantSchema, patchTenantSchema } from './tenants.schemas.js';
import * as svc from './tenants.service.js';

export const platformTenantsRoutes: FastifyPluginAsync = async (app) => {
  app.get('/', { preHandler: [authenticate, requirePlatformAdmin] }, async (req) => {
    const q = paginationQuerySchema.extend({ search: z.string().optional(), status: z.string().optional() }).parse(req.query);
    return svc.listTenants(q);
  });

  app.post('/', { preHandler: [authenticate, requirePlatformAdmin] }, async (req, reply) => {
    const body = createTenantSchema.parse(req.body);
    const result = await svc.createTenant(body, req.authUser!.id, req.ip);
    return reply.status(201).send(result);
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

  app.post('/:id/admins', { preHandler: [authenticate, requirePlatformAdmin] }, async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = addAdminSchema.parse(req.body);
    const membership = await svc.addAdmin(id, body, req.authUser!.id, req.ip);
    return reply.status(201).send(membership);
  });
};

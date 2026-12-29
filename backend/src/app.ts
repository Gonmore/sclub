import 'dotenv/config';
import Fastify from 'fastify';
import helmet from '@fastify/helmet';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { ZodError } from 'zod';
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import { env } from './config/env.js';
import { isAppError } from './lib/errors.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { meRoutes } from './modules/me/me.routes.js';
import { platformTenantsRoutes } from './modules/platform/tenants.routes.js';
import { platformUsersRoutes } from './modules/platform/users.routes.js';
import { disciplinesRoutes, tenantDisciplinesRoutes } from './modules/disciplines/disciplines.routes.js';
import { tenantClubsRoutes, clubRoutes } from './modules/clubs/clubs.routes.js';
import { staffRolesRoutes, staffRoutes } from './modules/staff/staff.routes.js';
import { filesRoutes } from './modules/files/files.routes.js';
import { tenantMembersRoutes } from './modules/tenants/members.routes.js';
import { athletesRoutes } from './modules/athletes/athletes.routes.js';
import { competitionsRoutes } from './modules/competitions/competitions.routes.js';
import { inventoryRoutes } from './modules/inventory/inventory.routes.js';
import { reportsRoutes } from './modules/reports/reports.routes.js';
import { attendanceRoutes } from './modules/attendance/attendance.routes.js';
import { publicRoutes } from './modules/attendance/public.routes.js';
import { financeRoutes } from './modules/finance/finance.routes.js';
import { sportsHistoryRoutes } from './modules/sports-history/sports-history.routes.js';
import { medicalRoutes } from './modules/medical/medical.routes.js';
import { healthProgressRoutes } from './modules/health-progress/health-progress.routes.js';
import { photoObjectivesRoutes } from './modules/photo-objectives/photo-objectives.routes.js';

export async function buildApp() {
  const app = Fastify({
    logger: { level: env.LOG_LEVEL },
    trustProxy: env.TRUST_PROXY,
    requestIdHeader: 'x-request-id',
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(helmet, { global: true });
  await app.register(cors, { origin: env.CORS_ORIGINS, credentials: true });
  await app.register(cookie);
  await app.register(rateLimit, { max: env.RATE_LIMIT_GLOBAL_PER_MIN, timeWindow: '1 minute' });

  if (env.API_DOCS_ENABLED) {
    await app.register(swagger, {
      openapi: {
        info: { title: 'SClub API', version: '0.1.0' },
        servers: [{ url: env.API_PUBLIC_URL }],
      },
      transform: (await import('fastify-type-provider-zod')).jsonSchemaTransform,
    });
    await app.register(swaggerUi, { routePrefix: '/api/docs' });
  }

  const FIELD_LABELS = { name: 'Nombre', slug: 'Slug', email: 'Email', password: 'Contrasena', fullName: 'Nombre completo', firstName: 'Nombre', lastName: 'Apellido', clubId: 'Club', tenantId: 'Tenant', divisionId: 'Division', disciplineId: 'Disciplina', amount: 'Monto', description: 'Descripcion', title: 'Titulo', kind: 'Tipo', quantity: 'Cantidad', code: 'Codigo', targetCount: 'Cantidad objetivo', scope: 'Alcance' };
  const formatIssues = (issues: any[]) => { if (!Array.isArray(issues) || issues.length === 0) return 'Solicitud invalida'; return issues.slice(0, 4).map((i) => { const path = Array.isArray(i && i.path) ? i.path .filter((pp: any) => typeof pp === 'string' || typeof pp === 'number').join('.') : ''; const label = (FIELD_LABELS as any)[path] || (FIELD_LABELS as any)[(path.split('.').pop()) || ''] || path || 'Campo'; const raw = (typeof i?.message === 'string') ? i.message : 'invalido'; const msg = /required/i.test(raw) ? 'es requerido' : raw; return label + ': ' + msg; }).join('. '); };
  app.setErrorHandler((err: any, req, reply) => {
    const requestId = req.id;
    if (isAppError(err)) {
      return reply.status(err.statusCode).send({
        error: { code: err.code, message: err.message, details: err.details, requestId },
      });
    }
    if (err instanceof ZodError) {
      return reply.status(400).send({
        error: { code: 'VALIDATION_ERROR', message: formatIssues(err.issues), details: { issues: err.issues }, requestId },
      });
    }
    if (err && (err.code === 'FST_ERR_VALIDATION' || err.validation)) {
      return reply.status(400).send({
        error: { code: 'VALIDATION_ERROR', message: formatIssues(err.validation), details: { issues: err.validation }, requestId },
      });
    }
    if (err?.statusCode === 429) {
      return reply.status(429).send({ error: { code: 'RATE_LIMITED', message: 'Too many requests', requestId } });
    }
    req.log.error({ err, requestId }, 'Unhandled error');
    return reply.status(500).send({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error', requestId } });
  });

  app.setNotFoundHandler((req, reply) => {
    reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Route not found', requestId: req.id } });
  });

  await app.register(async (api) => {
    await api.register(healthRoutes);
    await api.register(authRoutes, { prefix: '/auth' });
    await api.register(meRoutes, { prefix: '/me' });
    await api.register(platformTenantsRoutes, { prefix: '/platform/tenants' });
    await api.register(platformUsersRoutes, { prefix: '/platform/users' });
    await api.register(disciplinesRoutes, { prefix: '/disciplines' });
    await api.register(tenantDisciplinesRoutes, { prefix: '/tenants/:tenantId/disciplines' });
    await api.register(tenantClubsRoutes, { prefix: '/tenants/:tenantId/clubs' });
    await api.register(clubRoutes, { prefix: '/clubs' });
    await api.register(staffRolesRoutes, { prefix: '/tenants/:tenantId/staff-roles' });
    await api.register(staffRoutes, { prefix: '/clubs/:clubId/staff' });
    await api.register(filesRoutes, { prefix: '/files' });
    await api.register(tenantMembersRoutes, { prefix: '/tenants/:tenantId/members' });
    await api.register(athletesRoutes, { prefix: '/clubs' });
    await api.register(competitionsRoutes, { prefix: '/clubs' });
    await api.register(inventoryRoutes, { prefix: '/clubs' });
    await api.register(reportsRoutes, { prefix: '/clubs' });
    await api.register(attendanceRoutes, { prefix: '/clubs' });
    await api.register(publicRoutes, { prefix: '/public' });
    await api.register(financeRoutes, { prefix: '/clubs' });
    await api.register(sportsHistoryRoutes, { prefix: '/clubs' });
    await api.register(medicalRoutes, { prefix: '/clubs' });
    await api.register(healthProgressRoutes, { prefix: '/clubs' });
    await api.register(photoObjectivesRoutes, { prefix: '/clubs' });
  }, { prefix: '/api/v1' });

  return app;
}



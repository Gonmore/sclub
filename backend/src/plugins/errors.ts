import type { FastifyError, FastifyPluginAsync } from 'fastify';
import { ZodError } from 'zod';
import { isAppError } from '../lib/errors.js';

const FIELD_LABELS: Record<string, string> = {
  name: 'Nombre', slug: 'Slug', shortName: 'Nombre corto', city: 'Ciudad', disciplineId: 'Disciplina',
  primaryColor: 'Color principal', secondaryColor: 'Color secundario', logoFileId: 'Logo',
  email: 'Email', password: 'Contraseña', fullName: 'Nombre completo', firstName: 'Nombre', lastName: 'Apellido',
  phone: 'Teléfono', documentType: 'Tipo de documento', documentNumber: 'Documento', birthDate: 'Fecha de nacimiento',
  sex: 'Sexo', divisionId: 'División', clubId: 'Club', tenantId: 'Tenant', role: 'Rol',
  amount: 'Monto', period: 'Periodo', description: 'Descripción', occurredOn: 'Fecha', dueDate: 'Fecha de vencimiento',
  validFrom: 'Vigente desde', validTo: 'Vigente hasta', startsOn: 'Fecha inicio', endsOn: 'Fecha fin',
  scheduledStart: 'Inicio', scheduledEnd: 'Fin', title: 'Título', eventType: 'Tipo', status: 'Estado',
  categoryId: 'Categoría', kind: 'Tipo', quantity: 'Cantidad', sku: 'SKU', unitCost: 'Costo unitario',
  reason: 'Motivo', notes: 'Notas', maxClubs: 'Máximo de clubes', maxModulesPerClub: 'Máximo de módulos',
  currency: 'Moneda', timezone: 'Zona horaria', locale: 'Idioma', contactEmail: 'Email de contacto',
  owner: 'Propietario',
};

function formatIssues(issues: any[]): string {
  if (!Array.isArray(issues) || issues.length === 0) return 'Solicitud inválida';
  const parts = issues.slice(0, 4).map((i) => {
    const path = Array.isArray(i?.path) ? i.path.filter((p: any) => typeof p === 'string' || typeof p === 'number').join('.') : '';
    const label = FIELD_LABELS[path] || FIELD_LABELS[path.split('.').pop() || ''] || path || 'Campo';
    const raw = typeof i?.message === 'string' ? i.message : 'inválido';
    const msg = /required/i.test(raw) ? 'es requerido' : raw;
    return `${label}: ${msg}`;
  });
  return parts.join('. ');
}

export const errorsPlugin: FastifyPluginAsync = async (app) => {
  app.setErrorHandler((err: FastifyError | Error, req, reply) => {
    const requestId = req.id;
    if (isAppError(err)) {
      return reply.status(err.statusCode).send({
        error: { code: err.code, message: err.message, details: err.details, requestId },
      });
    }
    if (err instanceof ZodError) {
      return reply.status(400).send({
        error: { code: 'VALIDATION_ERROR', message: formatIssues(err.issues as any[]), details: { issues: err.issues }, requestId },
      });
    }
    const anyErr = err as any;
    if (anyErr?.code === 'FST_ERR_VALIDATION' || anyErr?.validation) {
      return reply.status(400).send({
        error: { code: 'VALIDATION_ERROR', message: formatIssues(anyErr.validation), details: { issues: anyErr.validation }, requestId },
      });
    }
    if (anyErr?.statusCode === 429) {
      return reply.status(429).send({ error: { code: 'RATE_LIMITED', message: 'Too many requests', requestId } });
    }
    req.log.error({ err, requestId }, 'Unhandled error');
    return reply.status(500).send({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error', requestId } });
  });

  app.setNotFoundHandler((req, reply) => {
    reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Route not found', requestId: req.id } });
  });
};

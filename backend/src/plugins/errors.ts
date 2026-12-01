import type { FastifyError, FastifyPluginAsync } from 'fastify';
import { ZodError } from 'zod';
import { isAppError } from '../lib/errors.js';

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
        error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: { issues: err.issues }, requestId },
      });
    }
    const anyErr = err as any;
    if (anyErr?.code === 'FST_ERR_VALIDATION' || anyErr?.validation) {
      return reply.status(400).send({
        error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: { issues: anyErr.validation }, requestId },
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

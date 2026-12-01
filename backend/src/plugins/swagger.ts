import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { FastifyPluginAsync } from 'fastify';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';
import { env } from '../config/env.js';

export const swaggerPlugin: FastifyPluginAsync = async (app) => {
  if (!env.API_DOCS_ENABLED) return;
  await app.register(swagger, {
    openapi: {
      info: { title: 'SClub API', version: '0.1.0' },
      servers: [{ url: env.API_PUBLIC_URL }],
    },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUi, { routePrefix: '/api/docs' });
};

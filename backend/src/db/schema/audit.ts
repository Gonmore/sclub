import { index, jsonb, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { pgTable } from 'drizzle-orm/pg-core';
import { pk } from './_shared.js';
import { auditActorTypeEnum } from './enums.js';
import { users } from './platform.js';
import { tenants } from './tenancy.js';

export const auditLogs = pgTable('audit_logs', {
  id: pk(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
  clubId: uuid('club_id'),
  actorType: auditActorTypeEnum('actor_type').notNull(),
  actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
  actorAthleteId: uuid('actor_athlete_id'),
  action: varchar('action', { length: 60 }).notNull(),
  entityType: varchar('entity_type', { length: 60 }).notNull(),
  entityId: uuid('entity_id'),
  before: jsonb('before'),
  after: jsonb('after'),
  ip: varchar('ip', { length: 45 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('audit_tenant_created_idx').on(t.tenantId, t.createdAt),
  index('audit_entity_idx').on(t.entityType, t.entityId),
]);

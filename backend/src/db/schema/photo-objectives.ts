import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, pgTable, smallint, text, uuid, varchar } from 'drizzle-orm/pg-core';
import { pk, timestamps } from './_shared.js';
import { tenants } from './tenancy.js';
import { users } from './platform.js';
import { clubs } from './clubs.js';
import { divisions } from './clubs.js';
import { athletes } from './people.js';
import { files } from './files.js';
import { photoObjectiveScopeEnum, photoObjectiveKindEnum } from './enums.js';

export const photoObjectives = pgTable('photo_objectives', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  divisionId: uuid('division_id').references(() => divisions.id, { onDelete: 'cascade' }),
  scope: photoObjectiveScopeEnum('scope').notNull().default('club'),
  kind: photoObjectiveKindEnum('kind').notNull().default('image'),
  code: varchar('code', { length: 60 }).notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  description: text('description'),
  targetCount: smallint('target_count').notNull().default(1),
  sortOrder: smallint('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [
  index('photo_objectives_club_idx').on(t.clubId, t.divisionId),
  check('photo_objectives_target_chk', sql`${t.targetCount} >= 1`),
]);

export const photoObjectiveFiles = pgTable('photo_objective_files', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  objectiveId: uuid('objective_id').notNull().references(() => photoObjectives.id, { onDelete: 'cascade' }),
  fileId: uuid('file_id').notNull().references(() => files.id, { onDelete: 'cascade' }),
  athleteId: uuid('athlete_id').references(() => athletes.id, { onDelete: 'cascade' }),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamps.createdAt,
}, (t) => [
  index('photo_objective_files_obj_idx').on(t.objectiveId, t.athleteId),
  index('photo_objective_files_file_idx').on(t.fileId),
]);


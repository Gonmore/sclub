import { sql } from 'drizzle-orm';
import { boolean, check, date, index, jsonb, numeric, pgTable, smallint, text, uuid, varchar } from 'drizzle-orm/pg-core';
import { pk, timestamps } from './_shared.js';
import { performanceContextEnum, performanceDirectionEnum } from './enums.js';
import { tenants } from './tenancy.js';
import { users } from './platform.js';
import { athletes } from './people.js';
import { clubs } from './clubs.js';
import { files } from './files.js';
import { injuries } from './medical.js';

export const healthMeasurements = pgTable('health_measurements', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'cascade' }),
  measuredOn: date('measured_on').notNull(),
  heightCm: numeric('height_cm', { precision: 5, scale: 1 }),
  weightKg: numeric('weight_kg', { precision: 5, scale: 2 }),
  bodyFatPct: numeric('body_fat_pct', { precision: 5, scale: 2 }),
  bmi: numeric('bmi', { precision: 5, scale: 2 }),
  restingHrBpm: smallint('resting_hr_bpm'),
  recoveryHrBpm: smallint('recovery_hr_bpm'),
  systolicBp: smallint('systolic_bp'),
  diastolicBp: smallint('diastolic_bp'),
  waistCm: numeric('waist_cm', { precision: 5, scale: 1 }),
  notes: text('notes'),
  recordedBy: uuid('recorded_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [
  index('health_measurements_athlete_idx').on(t.athleteId, t.measuredOn),
]);

export const injuryCatalog = pgTable('injury_catalog', {
  id: pk(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
  clubId: uuid('club_id').references(() => clubs.id, { onDelete: 'cascade' }),
  disciplineId: uuid('discipline_id'),
  code: varchar('code', { length: 60 }).notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  bodyPart: varchar('body_part', { length: 60 }),
  defaultSeverity: varchar('default_severity', { length: 20 }),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
});

export const injuryAttachments = pgTable('injury_attachments', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  injuryId: uuid('injury_id').notNull().references(() => injuries.id, { onDelete: 'cascade' }),
  fileId: uuid('file_id').notNull().references(() => files.id, { onDelete: 'restrict' }),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamps.createdAt,
}, (t) => [index('injury_attachments_injury_idx').on(t.injuryId)]);

export const performanceMetricDefinitions = pgTable('performance_metric_definitions', {
  id: pk(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
  clubId: uuid('club_id').references(() => clubs.id, { onDelete: 'cascade' }),
  key: varchar('key', { length: 80 }).notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  unit: varchar('unit', { length: 30 }).notNull(),
  direction: performanceDirectionEnum('direction').notNull(),
  category: varchar('category', { length: 40 }).notNull().default('custom'),
  captureFields: jsonb('capture_fields').$type<Record<string, boolean>>().notNull().default({ value: true }),
  isSystem: boolean('is_system').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
}, (t) => [index('perf_metric_defs_scope_idx').on(t.clubId, t.key)]);

export const performanceTests = pgTable('performance_tests', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'cascade' }),
  metricKey: varchar('metric_key', { length: 80 }).notNull(),
  metricId: uuid('metric_id').references(() => performanceMetricDefinitions.id, { onDelete: 'set null' }),
  measuredOn: date('measured_on').notNull(),
  context: performanceContextEnum('context').notNull().default('regular'),
  valueNumeric: numeric('value_numeric', { precision: 10, scale: 3 }).notNull(),
  secondaryValue: numeric('secondary_value', { precision: 10, scale: 3 }),
  secondaryUnit: varchar('secondary_unit', { length: 30 }),
  unit: varchar('unit', { length: 30 }).notNull(),
  notes: text('notes'),
  recordedBy: uuid('recorded_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [
  index('performance_tests_athlete_metric_idx').on(t.athleteId, t.metricKey, t.measuredOn),
  check('performance_tests_value_chk', sql`${t.valueNumeric} >= 0`),
]);

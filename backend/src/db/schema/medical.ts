import { sql } from 'drizzle-orm';
import { check, date, index, numeric, pgTable, smallint, text, uuid, varchar } from 'drizzle-orm/pg-core';
import { pk, timestamps } from './_shared.js';
import { conditionStatusEnum, injuryContextEnum, injurySeverityEnum, injuryStatusEnum, medicalDocTypeEnum } from './enums.js';
import { tenants } from './tenancy.js';
import { users } from './platform.js';
import { athletes } from './people.js';
import { matches } from './competitions.js';
import { files } from './files.js';

export const medicalProfiles = pgTable('medical_profiles', {
  athleteId: uuid('athlete_id').primaryKey().references(() => athletes.id, { onDelete: 'cascade' }),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  bloodType: varchar('blood_type', { length: 5 }),
  allergies: text('allergies'),
  chronicConditions: text('chronic_conditions'),
  currentMedications: text('current_medications'),
  surgeries: text('surgeries'),
  familyHistory: text('family_history'),
  insuranceInfo: text('insurance_info'),
  emergencyContact: text('emergency_contact'),
  notes: text('notes'),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
});

export const medicalConditions = pgTable('medical_conditions', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  name: varchar('name', { length: 160 }).notNull(),
  diagnosedOn: date('diagnosed_on').notNull(),
  resolvedOn: date('resolved_on'),
  status: conditionStatusEnum('status').notNull().default('active'),
  notes: text('notes'),
  recordedBy: uuid('recorded_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [
  index('medical_conditions_athlete_idx').on(t.athleteId),
  check('medical_conditions_dates_chk', sql`${t.resolvedOn} is null or ${t.resolvedOn} >= ${t.diagnosedOn}`),
]);

export const injuries = pgTable('injuries', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  occurredOn: date('occurred_on').notNull(),
  context: injuryContextEnum('context').notNull(),
  matchId: uuid('match_id').references(() => matches.id, { onDelete: 'set null' }),
  bodyPart: varchar('body_part', { length: 60 }).notNull(),
  side: varchar('side', { length: 10 }),
  injuryType: varchar('injury_type', { length: 80 }).notNull(),
  diagnosis: text('diagnosis'),
  severity: injurySeverityEnum('severity').notNull(),
  estimatedDaysOut: smallint('estimated_days_out'),
  expectedReturnOn: date('expected_return_on'),
  clearedOn: date('cleared_on'),
  status: injuryStatusEnum('status').notNull().default('active'),
  reportedBy: uuid('reported_by').references(() => users.id, { onDelete: 'set null' }),
  notes: text('notes'),
  clearedNotes: text('cleared_notes'),
  customName: varchar('custom_name', { length: 120 }),
  catalogKey: varchar('catalog_key', { length: 80 }),
  ...timestamps,
}, (t) => [index('injuries_athlete_idx').on(t.athleteId)]);

export const treatments = pgTable('treatments', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  injuryId: uuid('injury_id').references(() => injuries.id, { onDelete: 'set null' }),
  name: varchar('name', { length: 160 }).notNull(),
  startedOn: date('started_on').notNull(),
  endsOn: date('ends_on'),
  notes: text('notes'),
  recordedBy: uuid('recorded_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [index('treatments_athlete_idx').on(t.athleteId)]);

export const medicalDocuments = pgTable('medical_documents', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  fileId: uuid('file_id').notNull().references(() => files.id, { onDelete: 'restrict' }),
  docType: medicalDocTypeEnum('doc_type').notNull(),
  title: varchar('title', { length: 160 }).notNull(),
  recordedBy: uuid('recorded_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [index('medical_documents_athlete_idx').on(t.athleteId)]);

export const anthropometrics = pgTable('anthropometrics', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  measuredOn: date('measured_on').notNull(),
  heightCm: numeric('height_cm', { precision: 5, scale: 1 }),
  weightKg: numeric('weight_kg', { precision: 5, scale: 2 }),
  bodyFatPct: numeric('body_fat_pct', { precision: 5, scale: 2 }),
  notes: text('notes'),
  recordedBy: uuid('recorded_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [index('anthropometrics_athlete_idx').on(t.athleteId)]);

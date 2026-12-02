import { sql } from 'drizzle-orm';
import { boolean, check, date, index, numeric, pgTable, smallint, text, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { citext, pk, timestamps } from './_shared.js';
import { athleteStatusEnum, dominantSideEnum, personStatusEnum, rosterStatusEnum, sexEnum } from './enums.js';
import { users } from './platform.js';
import { tenants } from './tenancy.js';
import { clubs, divisions, disciplinePositions } from './clubs.js';
import { files } from './files.js';

export const staffRoles = pgTable('staff_roles', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  code: varchar('code', { length: 40 }).notNull(),
  name: varchar('name', { length: 80 }).notNull(),
  permissions: text('permissions').array().notNull().default(sql`'{}'::text[]`),
  isSystem: boolean('is_system').notNull().default(false),
  ...timestamps,
}, (t) => [uniqueIndex('staff_roles_tenant_code_uq').on(t.tenantId, t.code)]);

export const staffMembers = pgTable('staff_members', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  firstName: varchar('first_name', { length: 80 }).notNull(),
  lastName: varchar('last_name', { length: 80 }).notNull(),
  documentNumber: varchar('document_number', { length: 40 }),
  email: citext('email').notNull(),
  phone: varchar('phone', { length: 30 }),
  photoFileId: uuid('photo_file_id').references(() => files.id, { onDelete: 'set null' }),
  licenseInfo: text('license_info'),
  isClubAdmin: boolean('is_club_admin').notNull().default(false),
  status: personStatusEnum('status').notNull().default('active'),
  ...timestamps,
}, (t) => [
  uniqueIndex('staff_members_club_email_uq').on(t.clubId, t.email),
  index('staff_members_user_idx').on(t.userId),
  index('staff_members_tenant_email_idx').on(t.tenantId, t.email),
]);

export const staffAssignments = pgTable('staff_assignments', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  staffMemberId: uuid('staff_member_id').notNull().references(() => staffMembers.id, { onDelete: 'cascade' }),
  divisionId: uuid('division_id').notNull().references(() => divisions.id, { onDelete: 'restrict' }),
  staffRoleId: uuid('staff_role_id').notNull().references(() => staffRoles.id, { onDelete: 'restrict' }),
  startsOn: date('starts_on').notNull(),
  endsOn: date('ends_on'),
  isHead: boolean('is_head').notNull().default(false),
  ...timestamps,
}, (t) => [
  uniqueIndex('staff_assignments_active_uq').on(t.staffMemberId, t.divisionId, t.staffRoleId).where(sql`${t.endsOn} is null`),
  index('staff_assignments_division_idx').on(t.divisionId),
  check('staff_assignments_dates_chk', sql`${t.endsOn} is null or ${t.endsOn} >= ${t.startsOn}`),
]);

export const athletes = pgTable('athletes', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  firstName: varchar('first_name', { length: 80 }).notNull(),
  lastName: varchar('last_name', { length: 80 }).notNull(),
  documentType: varchar('document_type', { length: 20 }).notNull(),
  documentNumber: varchar('document_number', { length: 40 }).notNull(),
  birthDate: date('birth_date').notNull(),
  sex: sexEnum('sex').notNull(),
  nationality: varchar('nationality', { length: 60 }),
  email: citext('email'),
  googleSub: varchar('google_sub', { length: 64 }),
  avatarUrl: text('avatar_url'),
  phone: varchar('phone', { length: 30 }),
  address: text('address'),
  photoFileId: uuid('photo_file_id').references(() => files.id, { onDelete: 'set null' }),
  dominantSide: dominantSideEnum('dominant_side'),
  baseHeightCm: numeric('base_height_cm', { precision: 5, scale: 1 }),
  baseWeightKg: numeric('base_weight_kg', { precision: 5, scale: 2 }),
  status: athleteStatusEnum('status').notNull().default('active'),
  notes: text('notes'),
  ...timestamps,
}, (t) => [
  uniqueIndex('athletes_tenant_document_uq').on(t.tenantId, t.documentType, t.documentNumber),
  uniqueIndex('athletes_tenant_email_uq').on(t.tenantId, t.email).where(sql`${t.email} is not null`),
  index('athletes_tenant_name_idx').on(t.tenantId, t.lastName, t.firstName),
]);

export const athleteGuardians = pgTable('athlete_guardians', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'cascade' }),
  fullName: varchar('full_name', { length: 160 }).notNull(),
  relationship: varchar('relationship', { length: 40 }).notNull(),
  phone: varchar('phone', { length: 30 }).notNull(),
  email: citext('email'),
  documentNumber: varchar('document_number', { length: 40 }),
  isPrimary: boolean('is_primary').notNull().default(false),
  ...timestamps,
}, (t) => [
  index('athlete_guardians_athlete_idx').on(t.athleteId),
  uniqueIndex('athlete_guardians_primary_uq').on(t.athleteId).where(sql`${t.isPrimary}`),
]);

export const rosterEntries = pgTable('roster_entries', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  divisionId: uuid('division_id').notNull().references(() => divisions.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  jerseyNumber: smallint('jersey_number'),
  positionId: uuid('position_id').references(() => disciplinePositions.id, { onDelete: 'set null' }),
  joinedOn: date('joined_on').notNull(),
  leftOn: date('left_on'),
  status: rosterStatusEnum('status').notNull().default('active'),
  isBillingPrimary: boolean('is_billing_primary').notNull().default(false),
  isGuest: boolean('is_guest').notNull().default(false),
  notes: text('notes'),
  ...timestamps,
}, (t) => [
  uniqueIndex('roster_active_uq').on(t.divisionId, t.athleteId).where(sql`${t.leftOn} is null`),
  uniqueIndex('roster_jersey_uq').on(t.divisionId, t.jerseyNumber).where(sql`${t.leftOn} is null and ${t.jerseyNumber} is not null`),
  uniqueIndex('roster_billing_primary_uq').on(t.clubId, t.athleteId).where(sql`${t.isBillingPrimary} and ${t.leftOn} is null`),
  index('roster_athlete_idx').on(t.athleteId),
  index('roster_club_division_idx').on(t.clubId, t.divisionId),
  check('roster_dates_chk', sql`${t.leftOn} is null or ${t.leftOn} >= ${t.joinedOn}`),
  check('roster_jersey_chk', sql`${t.jerseyNumber} is null or ${t.jerseyNumber} between 0 and 999`),
]);
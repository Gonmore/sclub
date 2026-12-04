import { sql } from 'drizzle-orm';
import { boolean, char, check, date, index, jsonb, numeric, pgTable, primaryKey, smallint, text, unique, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { pk, timestamps, tstz } from './_shared.js';
import { branchEnum, clubStatusEnum, divisionKindEnum, moduleCodeEnum } from './enums.js';
import { users } from './platform.js';
import { tenants } from './tenancy.js';
import { files } from './files.js';

export const disciplines = pgTable('disciplines', {
  id: pk(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
  code: varchar('code', { length: 40 }).notNull(),
  name: varchar('name', { length: 80 }).notNull(),
  periods: jsonb('periods').$type<{ code: string; label: string; minutes: number | null }[]>().notNull(),
  playersOnField: smallint('players_on_field').notNull(),
  maxCallups: smallint('max_callups').notNull(),
  maxSubstitutions: smallint('max_substitutions'),
  tracksMinutes: boolean('tracks_minutes').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
}, (t) => [
  unique('disciplines_scope_code_uq').on(t.tenantId, t.code).nullsNotDistinct(),
  check('disciplines_players_chk', sql`${t.playersOnField} > 0 and ${t.maxCallups} >= ${t.playersOnField}`),
]);

export const disciplinePositions = pgTable('discipline_positions', {
  id: pk(),
  disciplineId: uuid('discipline_id').notNull().references(() => disciplines.id, { onDelete: 'cascade' }),
  code: varchar('code', { length: 20 }).notNull(),
  name: varchar('name', { length: 60 }).notNull(),
  line: varchar('line', { length: 20 }),
  sortOrder: smallint('sort_order').notNull().default(0),
}, (t) => [uniqueIndex('discipline_positions_uq').on(t.disciplineId, t.code)]);

export const disciplineEventTypes = pgTable('discipline_event_types', {
  id: pk(),
  disciplineId: uuid('discipline_id').notNull().references(() => disciplines.id, { onDelete: 'cascade' }),
  code: varchar('code', { length: 40 }).notNull(),
  name: varchar('name', { length: 80 }).notNull(),
  statKey: varchar('stat_key', { length: 40 }).notNull(),
  relatedRole: varchar('related_role', { length: 20 }),
  removesPlayer: boolean('removes_player').notNull().default(false),
  icon: varchar('icon', { length: 40 }),
  sortOrder: smallint('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
}, (t) => [uniqueIndex('discipline_event_types_uq').on(t.disciplineId, t.code)]);

export const disciplineFormations = pgTable('discipline_formations', {
  id: pk(),
  disciplineId: uuid('discipline_id').notNull().references(() => disciplines.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 20 }).notNull(),
  slots: jsonb('slots').$type<{ index: number; positionCode: string; x: number; y: number }[]>().notNull(),
}, (t) => [uniqueIndex('discipline_formations_uq').on(t.disciplineId, t.name)]);

export const clubs = pgTable('clubs', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  disciplineId: uuid('discipline_id').notNull().references(() => disciplines.id, { onDelete: 'restrict' }),
  name: varchar('name', { length: 120 }).notNull(),
  shortName: varchar('short_name', { length: 30 }),
  slug: varchar('slug', { length: 80 }).notNull(),
  logoFileId: uuid('logo_file_id').references(() => files.id, { onDelete: 'set null' }),
  primaryColor: char('primary_color', { length: 7 }),
  secondaryColor: char('secondary_color', { length: 7 }),
  city: varchar('city', { length: 80 }),
  foundedOn: date('founded_on'),
  status: clubStatusEnum('status').notNull().default('active'),
  archivedAt: tstz('archived_at'),
  ...timestamps,
}, (t) => [
  uniqueIndex('clubs_tenant_slug_uq').on(t.tenantId, t.slug),
  index('clubs_tenant_status_idx').on(t.tenantId, t.status),
  check('clubs_colors_chk', sql`(${t.primaryColor} is null or ${t.primaryColor} ~ '^#[0-9A-Fa-f]{6}$') and (${t.secondaryColor} is null or ${t.secondaryColor} ~ '^#[0-9A-Fa-f]{6}$')`),
]);

export const clubModules = pgTable('club_modules', {
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'cascade' }),
  module: moduleCodeEnum('module').notNull(),
  enabledAt: tstz('enabled_at').notNull().defaultNow(),
  enabledBy: uuid('enabled_by').references(() => users.id, { onDelete: 'set null' }),
}, (t) => [primaryKey({ columns: [t.clubId, t.module] })]);

export const divisions = pgTable('divisions', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  branch: branchEnum('branch').notNull(),
  name: varchar('name', { length: 60 }).notNull(),
  kind: divisionKindEnum('kind').notNull(),
  categoryCode: varchar('category_code', { length: 20 }),
  birthYearFrom: smallint('birth_year_from'),
  birthYearTo: smallint('birth_year_to'),
  isPaid: boolean('is_paid').notNull().default(false),
  monthlyFee: numeric('monthly_fee', { precision: 14, scale: 2 }),
  sortOrder: smallint('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
}, (t) => [
  uniqueIndex('divisions_club_branch_name_uq').on(t.clubId, t.branch, t.name),
  index('divisions_club_idx').on(t.clubId),
  check('divisions_birth_years_chk', sql`${t.birthYearFrom} is null or ${t.birthYearTo} is null or ${t.birthYearFrom} <= ${t.birthYearTo}`),
]);

export const venues = pgTable('venues', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  name: varchar('name', { length: 120 }).notNull(),
  address: text('address'),
  latitude: numeric('latitude', { precision: 9, scale: 6 }),
  longitude: numeric('longitude', { precision: 9, scale: 6 }),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
}, (t) => [uniqueIndex('venues_club_name_uq').on(t.clubId, t.name)]);
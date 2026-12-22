import { sql } from 'drizzle-orm';
import { boolean, char, check, index, integer, jsonb, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { pgTable } from 'drizzle-orm/pg-core';
import { citext, pk, timestamps } from './_shared.js';
import { tenantRoleEnum, tenantStatusEnum } from './enums.js';
import { users } from './platform.js';

export const tenants = pgTable('tenants', {
  id: pk(),
  name: varchar('name', { length: 160 }).notNull(),
  slug: varchar('slug', { length: 80 }).notNull(),
  status: tenantStatusEnum('status').notNull().default('active'),
  maxClubs: integer('max_clubs').notNull(),
  maxModulesPerClub: integer('max_modules_per_club').notNull(),
    clubModuleLimits: jsonb('club_module_limits').$type<{ maxModules: number }[]>().notNull().default([]),
  currency: char('currency', { length: 3 }).notNull(),
  timezone: varchar('timezone', { length: 64 }).notNull(),
  locale: varchar('locale', { length: 10 }).notNull(),
  contactEmail: citext('contact_email'),
  notes: text('notes'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  licenseExpiresAt: timestamp('license_expires_at', { withTimezone: true }),
  ...timestamps,
}, (t) => [
  uniqueIndex('tenants_slug_uq').on(t.slug),
  check('tenants_max_clubs_chk', sql`${t.maxClubs} >= 1`),
  check('tenants_max_modules_chk', sql`${t.maxModulesPerClub} between 0 and 3`),
  check('tenants_slug_chk', sql`${t.slug} ~ '^[a-z0-9-]{3,80}$'`),
]);

export const tenantMemberships = pgTable('tenant_memberships', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: tenantRoleEnum('role').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
}, (t) => [
  uniqueIndex('tenant_memberships_uq').on(t.tenantId, t.userId),
  index('tenant_memberships_user_idx').on(t.userId),
]);

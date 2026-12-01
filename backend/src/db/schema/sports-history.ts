import { sql } from 'drizzle-orm';
import { boolean, check, date, index, jsonb, numeric, pgTable, primaryKey, smallint, text, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { pk, timestamps, tstz } from './_shared.js';
import { callupStatusEnum, snapshotSubjectEnum, teamSideEnum } from './enums.js';
import { tenants } from './tenancy.js';
import { users } from './platform.js';
import { clubs, divisions, disciplinePositions, disciplineEventTypes } from './clubs.js';
import { athletes, staffMembers, staffRoles } from './people.js';
import { matches, competitions, seasons } from './competitions.js';

export const matchStaff = pgTable('match_staff', {
  matchId: uuid('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  staffMemberId: uuid('staff_member_id').notNull().references(() => staffMembers.id, { onDelete: 'restrict' }),
  staffRoleId: uuid('staff_role_id').notNull().references(() => staffRoles.id, { onDelete: 'restrict' }),
}, (t) => [primaryKey({ columns: [t.matchId, t.staffMemberId, t.staffRoleId] }), index('match_staff_staff_idx').on(t.staffMemberId)]);

export const matchCallups = pgTable('match_callups', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  matchId: uuid('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  jerseyNumber: smallint('jersey_number'),
  positionId: uuid('position_id').references(() => disciplinePositions.id, { onDelete: 'set null' }),
  isStarter: boolean('is_starter').notNull().default(false),
  slotIndex: smallint('slot_index'),
  isCaptain: boolean('is_captain').notNull().default(false),
  isGuest: boolean('is_guest').notNull().default(false),
  minutesOverride: smallint('minutes_override'),
  status: callupStatusEnum('status').notNull().default('called'),
  ...timestamps,
}, (t) => [
  uniqueIndex('match_callups_uq').on(t.matchId, t.athleteId),
  uniqueIndex('match_callups_slot_uq').on(t.matchId, t.slotIndex).where(sql`${t.isStarter}`),
  uniqueIndex('match_callups_jersey_uq').on(t.matchId, t.jerseyNumber).where(sql`${t.jerseyNumber} is not null and ${t.status} = 'called'`),
  uniqueIndex('match_callups_captain_uq').on(t.matchId).where(sql`${t.isCaptain}`),
  check('match_callups_starter_chk', sql`not ${t.isStarter} or ${t.slotIndex} is not null`),
]);

export const matchEvents = pgTable('match_events', {
  id: uuid('id').primaryKey(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  matchId: uuid('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  eventTypeId: uuid('event_type_id').notNull().references(() => disciplineEventTypes.id, { onDelete: 'restrict' }),
  period: varchar('period', { length: 10 }).notNull(),
  minute: smallint('minute').notNull(),
  addedMinute: smallint('added_minute'),
  teamSide: teamSideEnum('team_side').notNull(),
  athleteId: uuid('athlete_id').references(() => athletes.id, { onDelete: 'restrict' }),
  relatedAthleteId: uuid('related_athlete_id').references(() => athletes.id, { onDelete: 'restrict' }),
  notes: varchar('notes', { length: 255 }),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: tstz('created_at').notNull().defaultNow(),
  deletedAt: tstz('deleted_at'),
}, (t) => [
  index('match_events_match_idx').on(t.matchId, t.minute),
  check('match_events_minute_chk', sql`${t.minute} >= 0 and coalesce(${t.addedMinute},0) >= 0`),
  check('match_events_own_athlete_chk', sql`${t.teamSide} = 'own' or (${t.athleteId} is null and ${t.relatedAthleteId} is null)`),
]);

export const athleteMatchStats = pgTable('athlete_match_stats', {
  matchId: uuid('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull(),
  seasonId: uuid('season_id').notNull().references(() => seasons.id, { onDelete: 'restrict' }),
  divisionId: uuid('division_id').notNull().references(() => divisions.id, { onDelete: 'restrict' }),
  competitionId: uuid('competition_id').notNull().references(() => competitions.id, { onDelete: 'restrict' }),
  started: boolean('started').notNull(),
  minutesPlayed: smallint('minutes_played').notNull().default(0),
  stats: jsonb('stats').$type<Record<string, number>>().notNull().default({}),
  computedAt: tstz('computed_at').notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.matchId, t.athleteId] }),
  index('ams_athlete_season_idx').on(t.athleteId, t.seasonId),
  index('ams_season_division_idx').on(t.seasonId, t.divisionId),
]);

export const seasonSnapshots = pgTable('season_snapshots', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  seasonId: uuid('season_id').notNull().references(() => seasons.id, { onDelete: 'restrict' }),
  subjectType: snapshotSubjectEnum('subject_type').notNull(),
  subjectId: uuid('subject_id').notNull(),
  data: jsonb('data').notNull(),
  generatedAt: tstz('generated_at').notNull().defaultNow(),
  generatedBy: uuid('generated_by').references(() => users.id, { onDelete: 'set null' }),
}, (t) => [uniqueIndex('season_snapshots_uq').on(t.seasonId, t.subjectType, t.subjectId)]);
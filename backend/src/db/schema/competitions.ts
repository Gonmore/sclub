import { sql } from 'drizzle-orm';
import { boolean, check, date, index, jsonb, pgTable, primaryKey, smallint, text, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { pk, timestamps, tstz } from './_shared.js';
import { competitionFormatEnum, competitionStatusEnum, competitionTeamSourceEnum, competitionTeamStatusEnum, matchStatusEnum, seasonStatusEnum, stageTypeEnum } from './enums.js';
import { users } from './platform.js';
import { tenants } from './tenancy.js';
import { clubs, divisions, venues } from './clubs.js';
import { files } from './files.js';

export const seasons = pgTable('seasons', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  name: varchar('name', { length: 60 }).notNull(),
  startsOn: date('starts_on').notNull(),
  endsOn: date('ends_on').notNull(),
  status: seasonStatusEnum('status').notNull().default('planned'),
  closedAt: tstz('closed_at'),
  closedBy: uuid('closed_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [
  uniqueIndex('seasons_club_name_uq').on(t.clubId, t.name),
  check('seasons_dates_chk', sql`${t.endsOn} >= ${t.startsOn}`),
]);

export const opponents = pgTable('opponents', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  name: varchar('name', { length: 120 }).notNull(),
  shortName: varchar('short_name', { length: 30 }),
  logoFileId: uuid('logo_file_id').references(() => files.id, { onDelete: 'set null' }),
  city: varchar('city', { length: 80 }),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
}, (t) => [uniqueIndex('opponents_club_name_uq').on(t.clubId, t.name)]);

export const competitions = pgTable('competitions', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  seasonId: uuid('season_id').notNull().references(() => seasons.id, { onDelete: 'restrict' }),
  divisionId: uuid('division_id').notNull().references(() => divisions.id, { onDelete: 'restrict' }),
  name: varchar('name', { length: 120 }).notNull(),
  organizer: varchar('organizer', { length: 120 }),
  format: competitionFormatEnum('format').notNull(),
  pointsWin: smallint('points_win').notNull().default(3),
  pointsDraw: smallint('points_draw').notNull().default(1),
  pointsLoss: smallint('points_loss').notNull().default(0),
  tiebreakers: text('tiebreakers').array().notNull().default(sql`'{points,goal_diff,goals_for,head_to_head}'::text[]`),
  status: competitionStatusEnum('status').notNull().default('planned'),
  teamCount: smallint('team_count'),
  groupCount: smallint('group_count'),
  prizes: jsonb('prizes').$type<{ position: number; sporting: string | null; economic: string | null }[]>().notNull().default([]),
  relegations: jsonb('relegations').$type<{ directTo: number; indirectTo: number | null }>(),
  qualifiers: smallint('qualifiers'),
  bracketPairs: jsonb('bracket_pairs').$type<{ round: string; pairs: [string, string][] }[]>().notNull().default([]),
  ...timestamps,
}, (t) => [
  uniqueIndex('competitions_season_division_name_uq').on(t.seasonId, t.divisionId, t.name),
  index('competitions_club_season_idx').on(t.clubId, t.seasonId),
]);

export const competitionStages = pgTable('competition_stages', {
  id: pk(),
  competitionId: uuid('competition_id').notNull().references(() => competitions.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 60 }).notNull(),
  type: stageTypeEnum('type').notNull(),
  sequence: smallint('sequence').notNull(),
  legs: smallint('legs').notNull().default(1),
  advanceCount: smallint('advance_count'),
}, (t) => [
  uniqueIndex('competition_stages_seq_uq').on(t.competitionId, t.sequence),
  check('competition_stages_legs_chk', sql`${t.legs} in (1, 2)`),
]);

export const competitionTeams = pgTable('competition_teams', {
  id: pk(),
  competitionId: uuid('competition_id').notNull().references(() => competitions.id, { onDelete: 'cascade' }),
  isOwnClub: boolean('is_own_club').notNull().default(false),
  opponentId: uuid('opponent_id').references(() => opponents.id, { onDelete: 'restrict' }),
  status: competitionTeamStatusEnum('status').notNull().default('active'),
  source: competitionTeamSourceEnum('source').notNull().default('manual'),
  carriedFromId: uuid('carried_from_id'),
  prevPosition: smallint('prev_position'),
}, (t) => [
  uniqueIndex('competition_teams_opponent_uq').on(t.competitionId, t.opponentId).where(sql`${t.opponentId} is not null`),
  uniqueIndex('competition_teams_own_uq').on(t.competitionId).where(sql`${t.isOwnClub}`),
  check('competition_teams_kind_chk', sql`(${t.isOwnClub} and ${t.opponentId} is null) or (not ${t.isOwnClub} and ${t.opponentId} is not null)`),
]);

export const stageTeamGroups = pgTable('stage_team_groups', {
  stageId: uuid('stage_id').notNull().references(() => competitionStages.id, { onDelete: 'cascade' }),
  teamId: uuid('team_id').notNull().references(() => competitionTeams.id, { onDelete: 'cascade' }),
  groupName: varchar('group_name', { length: 10 }),
  seed: smallint('seed'),
}, (t) => [primaryKey({ columns: [t.stageId, t.teamId] })]);

export const matches = pgTable('matches', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  seasonId: uuid('season_id').notNull().references(() => seasons.id, { onDelete: 'restrict' }),
  divisionId: uuid('division_id').notNull().references(() => divisions.id, { onDelete: 'restrict' }),
  competitionId: uuid('competition_id').notNull().references(() => competitions.id, { onDelete: 'restrict' }),
  stageId: uuid('stage_id').references(() => competitionStages.id, { onDelete: 'restrict' }),
  roundLabel: varchar('round_label', { length: 40 }),
  matchday: smallint('matchday'),
  homeTeamId: uuid('home_team_id').notNull().references(() => competitionTeams.id, { onDelete: 'restrict' }),
  awayTeamId: uuid('away_team_id').notNull().references(() => competitionTeams.id, { onDelete: 'restrict' }),
  isOwnMatch: boolean('is_own_match').notNull(),
  venueId: uuid('venue_id').references(() => venues.id, { onDelete: 'set null' }),
  venueText: varchar('venue_text', { length: 160 }),
  scheduledAt: tstz('scheduled_at'),
  durationMinutes: smallint('duration_minutes'),
  status: matchStatusEnum('status').notNull().default('scheduled'),
  homeScore: smallint('home_score'),
  awayScore: smallint('away_score'),
  homePenalties: smallint('home_penalties'),
  awayPenalties: smallint('away_penalties'),
  tieKey: varchar('tie_key', { length: 40 }),
  leg: smallint('leg'),
  bracketPosition: smallint('bracket_position'),
  formation: varchar('formation', { length: 20 }),
  notes: text('notes'),
  finishedAt: tstz('finished_at'),
  clockStartedAt: tstz('clock_started_at'),
  ...timestamps,
}, (t) => [
  index('matches_club_scheduled_idx').on(t.clubId, t.scheduledAt),
  index('matches_competition_idx').on(t.competitionId),
  index('matches_division_season_idx').on(t.divisionId, t.seasonId),
  check('matches_teams_chk', sql`${t.homeTeamId} <> ${t.awayTeamId}`),
  check('matches_scores_chk', sql`coalesce(${t.homeScore},0) >= 0 and coalesce(${t.awayScore},0) >= 0`),
  check('matches_penalties_chk', sql`coalesce(${t.homePenalties},0) >= 0 and coalesce(${t.awayPenalties},0) >= 0`),
]);
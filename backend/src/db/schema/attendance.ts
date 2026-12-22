import { sql } from 'drizzle-orm';
import { boolean, check, date, index, integer, jsonb, numeric, pgTable, primaryKey, smallint, text, time, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { pk, timestamps, tstz } from './_shared.js';
import { absenceRequestStatusEnum, attendanceEventTypeEnum, attendanceSessionStatusEnum, attendanceSourceEnum, attendanceStatusEnum } from './enums.js';
import { tenants } from './tenancy.js';
import { users } from './platform.js';
import { clubs, divisions, venues } from './clubs.js';
import { athletes } from './people.js';
import { matches } from './competitions.js';
import { files } from './files.js';

export const attendanceLocations = pgTable('attendance_locations', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  name: varchar('name', { length: 120 }).notNull(),
  locationLat: numeric('location_lat', { precision: 9, scale: 6 }).notNull(),
  locationLng: numeric('location_lng', { precision: 9, scale: 6 }).notNull(),
  geofenceRadiusMeters: smallint('geofence_radius_meters').notNull().default(1000),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
}, (t) => [index('attendance_locations_club_idx').on(t.clubId, t.isActive)]);

export const attendanceSchedules = pgTable('attendance_schedules', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  title: varchar('title', { length: 120 }).notNull(),
  eventType: attendanceEventTypeEnum('event_type').notNull(),
  venueId: uuid('venue_id').references(() => venues.id, { onDelete: 'set null' }),
  weekdays: integer('weekdays').array().notNull(),
  startTime: time('start_time').notNull(),
  endTime: time('end_time').notNull(),
  validFrom: date('valid_from').notNull(),
  validTo: date('valid_to'),
  toleranceMinutes: smallint('tolerance_minutes').notNull().default(10),
  opensMinutesBefore: smallint('opens_minutes_before').notNull().default(30),
  locationId: uuid('location_id'),
  locationName: varchar('location_name', { length: 120 }),
  locationLat: numeric('location_lat', { precision: 9, scale: 6 }),
  locationLng: numeric('location_lng', { precision: 9, scale: 6 }),
  geofenceRadiusMeters: smallint('geofence_radius_meters'),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
}, (t) => [index('attendance_schedules_club_idx').on(t.clubId)]);

export const attendanceSessions = pgTable('attendance_sessions', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  scheduleId: uuid('schedule_id').references(() => attendanceSchedules.id, { onDelete: 'set null' }),
  matchId: uuid('match_id').references(() => matches.id, { onDelete: 'set null' }),
  title: varchar('title', { length: 120 }).notNull(),
  eventType: attendanceEventTypeEnum('event_type').notNull(),
  venueId: uuid('venue_id').references(() => venues.id, { onDelete: 'set null' }),
  scheduledStart: tstz('scheduled_start').notNull(),
  scheduledEnd: tstz('scheduled_end').notNull(),
  toleranceMinutes: smallint('tolerance_minutes').notNull(),
  checkinOpensAt: tstz('checkin_opens_at').notNull(),
  checkinClosesAt: tstz('checkin_closes_at').notNull(),
  status: attendanceSessionStatusEnum('status').notNull().default('scheduled'),
  geofenceRadiusMeters: smallint('geofence_radius_meters'),
  locationId: uuid('location_id'),
  locationName: varchar('location_name', { length: 120 }),
  locationLat: numeric('location_lat', { precision: 9, scale: 6 }),
  locationLng: numeric('location_lng', { precision: 9, scale: 6 }),
  locationRequired: boolean('location_required').notNull().default(true),
  openedAt: tstz('opened_at'),
  openedBy: uuid('opened_by').references(() => users.id, { onDelete: 'set null' }),
  closedAt: tstz('closed_at'),
  closedBy: uuid('closed_by').references(() => users.id, { onDelete: 'set null' }),
  cancelReason: text('cancel_reason'),
  ...timestamps,
}, (t) => [
  uniqueIndex('attendance_sessions_schedule_start_uq').on(t.scheduleId, t.scheduledStart).where(sql`${t.scheduleId} is not null`),
  index('attendance_sessions_club_start_idx').on(t.clubId, t.scheduledStart),
  index('attendance_sessions_status_idx').on(t.status, t.checkinClosesAt),
  check('attendance_sessions_range_chk', sql`${t.scheduledEnd} > ${t.scheduledStart} and ${t.checkinClosesAt} >= ${t.checkinOpensAt}`),
]);

export const attendanceSessionDivisions = pgTable('attendance_session_divisions', {
  sessionId: uuid('session_id').notNull().references(() => attendanceSessions.id, { onDelete: 'cascade' }),
  divisionId: uuid('division_id').notNull().references(() => divisions.id, { onDelete: 'restrict' }),
}, (t) => [primaryKey({ columns: [t.sessionId, t.divisionId] }), index('asd_division_idx').on(t.divisionId)]);

export const attendanceRecords = pgTable('attendance_records', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  sessionId: uuid('session_id').notNull().references(() => attendanceSessions.id, { onDelete: 'cascade' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  status: attendanceStatusEnum('status').notNull(),
  source: attendanceSourceEnum('source').notNull(),
  checkedInAt: tstz('checked_in_at'),
  locationLat: numeric('location_lat', { precision: 9, scale: 6 }),
  locationLng: numeric('location_lng', { precision: 9, scale: 6 }),
  locationAccuracy: smallint('location_accuracy'),
  reason: text('reason'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [
  uniqueIndex('attendance_records_session_athlete_uq').on(t.sessionId, t.athleteId),
  index('attendance_records_club_session_idx').on(t.clubId, t.sessionId),
]);

export const attendanceRecordChanges = pgTable('attendance_record_changes', {
  id: pk(),
  recordId: uuid('record_id').notNull().references(() => attendanceRecords.id, { onDelete: 'cascade' }),
  changedBy: uuid('changed_by').references(() => users.id, { onDelete: 'set null' }),
  before: jsonb('before'),
  after: jsonb('after'),
  reason: text('reason'),
  createdAt: tstz('created_at').notNull().defaultNow(),
}, (t) => [index('attendance_record_changes_record_idx').on(t.recordId)]);

export const absenceRequests = pgTable('absence_requests', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  sessionId: uuid('session_id').references(() => attendanceSessions.id, { onDelete: 'set null' }),
  requestedDate: date('requested_date').notNull(),
  reason: text('reason').notNull(),
  status: absenceRequestStatusEnum('status').notNull().default('pending'),
  attachmentFileId: uuid('attachment_file_id').references(() => files.id, { onDelete: 'set null' }),
  reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: tstz('reviewed_at'),
  reviewNote: text('review_note'),
  ...timestamps,
}, (t) => [index('absence_requests_club_status_idx').on(t.clubId, t.status), index('absence_requests_athlete_idx').on(t.athleteId)]);
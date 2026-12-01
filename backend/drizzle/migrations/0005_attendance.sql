DO $$ BEGIN CREATE TYPE "public"."attendance_event_type" AS ENUM('training','match','gym','other'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."attendance_session_status" AS ENUM('scheduled','open','closed','cancelled'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."attendance_status" AS ENUM('present','late','absent','justified'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."attendance_source" AS ENUM('qr','manual','system_close','justification'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."absence_request_status" AS ENUM('pending','approved','rejected','cancelled'); EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS "attendance_schedules" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "title" varchar(120) NOT NULL,
  "event_type" "attendance_event_type" NOT NULL,
  "venue_id" uuid,
  "weekdays" integer[] NOT NULL,
  "start_time" time NOT NULL,
  "end_time" time NOT NULL,
  "valid_from" date NOT NULL,
  "valid_to" date,
  "tolerance_minutes" smallint DEFAULT 10 NOT NULL,
  "opens_minutes_before" smallint DEFAULT 30 NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "attendance_schedules" ADD CONSTRAINT "attendance_schedules_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "attendance_schedules" ADD CONSTRAINT "attendance_schedules_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "attendance_schedules" ADD CONSTRAINT "attendance_schedules_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venues"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "attendance_schedules_club_idx" ON "attendance_schedules" USING btree ("club_id");

CREATE TABLE IF NOT EXISTS "attendance_sessions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "schedule_id" uuid,
  "match_id" uuid,
  "title" varchar(120) NOT NULL,
  "event_type" "attendance_event_type" NOT NULL,
  "venue_id" uuid,
  "scheduled_start" timestamptz NOT NULL,
  "scheduled_end" timestamptz NOT NULL,
  "tolerance_minutes" smallint NOT NULL,
  "checkin_opens_at" timestamptz NOT NULL,
  "checkin_closes_at" timestamptz NOT NULL,
  "status" "attendance_session_status" DEFAULT 'scheduled' NOT NULL,
  "geofence_radius_meters" smallint,
  "location_required" boolean DEFAULT true NOT NULL,
  "opened_at" timestamptz,
  "opened_by" uuid,
  "closed_at" timestamptz,
  "closed_by" uuid,
  "cancel_reason" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "attendance_sessions_range_chk" CHECK ("scheduled_end" > "scheduled_start" and "checkin_closes_at" >= "checkin_opens_at")
);
DO $$ BEGIN ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_schedule_id_attendance_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."attendance_schedules"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venues"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_opened_by_users_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "attendance_sessions" ADD CONSTRAINT "attendance_sessions_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "attendance_sessions_schedule_start_uq" ON "attendance_sessions" USING btree ("schedule_id","scheduled_start") WHERE "schedule_id" is not null;
CREATE INDEX IF NOT EXISTS "attendance_sessions_club_start_idx" ON "attendance_sessions" USING btree ("club_id","scheduled_start");
CREATE INDEX IF NOT EXISTS "attendance_sessions_status_idx" ON "attendance_sessions" USING btree ("status","checkin_closes_at");

CREATE TABLE IF NOT EXISTS "attendance_session_divisions" (
  "session_id" uuid NOT NULL,
  "division_id" uuid NOT NULL,
  PRIMARY KEY ("session_id","division_id")
);
DO $$ BEGIN ALTER TABLE "attendance_session_divisions" ADD CONSTRAINT "attendance_session_divisions_session_id_attendance_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."attendance_sessions"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "attendance_session_divisions" ADD CONSTRAINT "attendance_session_divisions_division_id_divisions_id_fk" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "asd_division_idx" ON "attendance_session_divisions" USING btree ("division_id");

CREATE TABLE IF NOT EXISTS "attendance_records" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "session_id" uuid NOT NULL,
  "athlete_id" uuid NOT NULL,
  "status" "attendance_status" NOT NULL,
  "source" "attendance_source" NOT NULL,
  "checked_in_at" timestamptz,
  "location_lat" numeric(9,6),
  "location_lng" numeric(9,6),
  "location_accuracy" smallint,
  "reason" text,
  "created_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_session_id_attendance_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."attendance_sessions"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "attendance_records_session_athlete_uq" ON "attendance_records" USING btree ("session_id","athlete_id");
CREATE INDEX IF NOT EXISTS "attendance_records_club_session_idx" ON "attendance_records" USING btree ("club_id","session_id");

CREATE TABLE IF NOT EXISTS "attendance_record_changes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "record_id" uuid NOT NULL,
  "changed_by" uuid,
  "before" jsonb,
  "after" jsonb,
  "reason" text,
  "created_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "attendance_record_changes" ADD CONSTRAINT "attendance_record_changes_record_id_attendance_records_id_fk" FOREIGN KEY ("record_id") REFERENCES "public"."attendance_records"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "attendance_record_changes" ADD CONSTRAINT "attendance_record_changes_changed_by_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "attendance_record_changes_record_idx" ON "attendance_record_changes" USING btree ("record_id");

CREATE TABLE IF NOT EXISTS "absence_requests" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "athlete_id" uuid NOT NULL,
  "session_id" uuid,
  "requested_date" date NOT NULL,
  "reason" text NOT NULL,
  "status" "absence_request_status" DEFAULT 'pending' NOT NULL,
  "attachment_file_id" uuid,
  "reviewed_by" uuid,
  "reviewed_at" timestamptz,
  "review_note" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "absence_requests" ADD CONSTRAINT "absence_requests_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "absence_requests" ADD CONSTRAINT "absence_requests_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "absence_requests" ADD CONSTRAINT "absence_requests_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "absence_requests" ADD CONSTRAINT "absence_requests_session_id_attendance_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."attendance_sessions"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "absence_requests" ADD CONSTRAINT "absence_requests_attachment_file_id_files_id_fk" FOREIGN KEY ("attachment_file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "absence_requests" ADD CONSTRAINT "absence_requests_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "absence_requests_club_status_idx" ON "absence_requests" USING btree ("club_id","status");
CREATE INDEX IF NOT EXISTS "absence_requests_athlete_idx" ON "absence_requests" USING btree ("athlete_id");
DO $$ BEGIN CREATE TYPE "public"."callup_status" AS ENUM('called','withdrawn'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."team_side" AS ENUM('own','opponent'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."snapshot_subject" AS ENUM('athlete','staff'); EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS "match_staff" (
  "match_id" uuid NOT NULL,
  "staff_member_id" uuid NOT NULL,
  "staff_role_id" uuid NOT NULL,
  PRIMARY KEY ("match_id","staff_member_id","staff_role_id")
);
DO $$ BEGIN ALTER TABLE "match_staff" ADD CONSTRAINT "match_staff_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "match_staff" ADD CONSTRAINT "match_staff_staff_member_id_staff_members_id_fk" FOREIGN KEY ("staff_member_id") REFERENCES "public"."staff_members"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "match_staff" ADD CONSTRAINT "match_staff_staff_role_id_staff_roles_id_fk" FOREIGN KEY ("staff_role_id") REFERENCES "public"."staff_roles"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "match_staff_staff_idx" ON "match_staff" USING btree ("staff_member_id");

CREATE TABLE IF NOT EXISTS "match_callups" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "match_id" uuid NOT NULL,
  "athlete_id" uuid NOT NULL,
  "jersey_number" smallint,
  "position_id" uuid,
  "is_starter" boolean DEFAULT false NOT NULL,
  "slot_index" smallint,
  "is_captain" boolean DEFAULT false NOT NULL,
  "is_guest" boolean DEFAULT false NOT NULL,
  "minutes_override" smallint,
  "status" "callup_status" DEFAULT 'called' NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "match_callups_starter_chk" CHECK (not "is_starter" or "slot_index" is not null)
);
DO $$ BEGIN ALTER TABLE "match_callups" ADD CONSTRAINT "match_callups_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "match_callups" ADD CONSTRAINT "match_callups_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "match_callups" ADD CONSTRAINT "match_callups_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "match_callups" ADD CONSTRAINT "match_callups_position_id_discipline_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."discipline_positions"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "match_callups_uq" ON "match_callups" USING btree ("match_id","athlete_id");
CREATE UNIQUE INDEX IF NOT EXISTS "match_callups_slot_uq" ON "match_callups" USING btree ("match_id","slot_index") WHERE "is_starter";
CREATE UNIQUE INDEX IF NOT EXISTS "match_callups_jersey_uq" ON "match_callups" USING btree ("match_id","jersey_number") WHERE "jersey_number" is not null and "status" = 'called';
CREATE UNIQUE INDEX IF NOT EXISTS "match_callups_captain_uq" ON "match_callups" USING btree ("match_id") WHERE "is_captain";

CREATE TABLE IF NOT EXISTS "match_events" (
  "id" uuid PRIMARY KEY NOT NULL,
  "tenant_id" uuid NOT NULL,
  "match_id" uuid NOT NULL,
  "event_type_id" uuid NOT NULL,
  "period" varchar(10) NOT NULL,
  "minute" smallint NOT NULL,
  "added_minute" smallint,
  "team_side" "team_side" NOT NULL,
  "athlete_id" uuid,
  "related_athlete_id" uuid,
  "notes" varchar(255),
  "created_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "deleted_at" timestamptz,
  CONSTRAINT "match_events_minute_chk" CHECK ("minute" >= 0 and coalesce("added_minute",0) >= 0),
  CONSTRAINT "match_events_own_athlete_chk" CHECK ("team_side" = 'own' or ("athlete_id" is null and "related_athlete_id" is null))
);
DO $$ BEGIN ALTER TABLE "match_events" ADD CONSTRAINT "match_events_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "match_events" ADD CONSTRAINT "match_events_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "match_events" ADD CONSTRAINT "match_events_event_type_id_discipline_event_types_id_fk" FOREIGN KEY ("event_type_id") REFERENCES "public"."discipline_event_types"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "match_events" ADD CONSTRAINT "match_events_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "match_events" ADD CONSTRAINT "match_events_related_athlete_id_athletes_id_fk" FOREIGN KEY ("related_athlete_id") REFERENCES "public"."athletes"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "match_events" ADD CONSTRAINT "match_events_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "match_events_match_idx" ON "match_events" USING btree ("match_id","minute");

CREATE TABLE IF NOT EXISTS "athlete_match_stats" (
  "match_id" uuid NOT NULL,
  "athlete_id" uuid NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "season_id" uuid NOT NULL,
  "division_id" uuid NOT NULL,
  "competition_id" uuid NOT NULL,
  "started" boolean NOT NULL,
  "minutes_played" smallint DEFAULT 0 NOT NULL,
  "stats" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "computed_at" timestamptz DEFAULT now() NOT NULL,
  PRIMARY KEY ("match_id","athlete_id")
);
DO $$ BEGIN ALTER TABLE "athlete_match_stats" ADD CONSTRAINT "athlete_match_stats_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "athlete_match_stats" ADD CONSTRAINT "athlete_match_stats_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "athlete_match_stats" ADD CONSTRAINT "athlete_match_stats_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "athlete_match_stats" ADD CONSTRAINT "athlete_match_stats_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "athlete_match_stats" ADD CONSTRAINT "athlete_match_stats_division_id_divisions_id_fk" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "athlete_match_stats" ADD CONSTRAINT "athlete_match_stats_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "ams_athlete_season_idx" ON "athlete_match_stats" USING btree ("athlete_id","season_id");
CREATE INDEX IF NOT EXISTS "ams_season_division_idx" ON "athlete_match_stats" USING btree ("season_id","division_id");

CREATE TABLE IF NOT EXISTS "season_snapshots" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "season_id" uuid NOT NULL,
  "subject_type" "snapshot_subject" NOT NULL,
  "subject_id" uuid NOT NULL,
  "data" jsonb NOT NULL,
  "generated_at" timestamptz DEFAULT now() NOT NULL,
  "generated_by" uuid
);
DO $$ BEGIN ALTER TABLE "season_snapshots" ADD CONSTRAINT "season_snapshots_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "season_snapshots" ADD CONSTRAINT "season_snapshots_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "season_snapshots" ADD CONSTRAINT "season_snapshots_generated_by_users_id_fk" FOREIGN KEY ("generated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "season_snapshots_uq" ON "season_snapshots" USING btree ("season_id","subject_type","subject_id");
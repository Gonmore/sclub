DO $$ BEGIN CREATE TYPE "public"."sex" AS ENUM('male','female'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."dominant_side" AS ENUM('left','right','both'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."athlete_status" AS ENUM('active','inactive','transferred_out','retired'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."roster_status" AS ENUM('active','loaned','left'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."season_status" AS ENUM('planned','active','closed'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."competition_format" AS ENUM('league','knockout','league_knockout','groups_knockout','friendly'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."competition_status" AS ENUM('planned','in_progress','finished'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."stage_type" AS ENUM('league','group','knockout'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."match_status" AS ENUM('scheduled','live','finished','postponed','cancelled'); EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS "athletes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "first_name" varchar(80) NOT NULL,
  "last_name" varchar(80) NOT NULL,
  "document_type" varchar(20) NOT NULL,
  "document_number" varchar(40) NOT NULL,
  "birth_date" date NOT NULL,
  "sex" "sex" NOT NULL,
  "nationality" varchar(60),
  "email" citext,
  "phone" varchar(30),
  "address" text,
  "photo_file_id" uuid,
  "dominant_side" "dominant_side",
  "base_height_cm" numeric(5,1),
  "base_weight_kg" numeric(5,2),
  "status" "athlete_status" DEFAULT 'active' NOT NULL,
  "notes" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "athletes" ADD CONSTRAINT "athletes_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "athletes" ADD CONSTRAINT "athletes_photo_file_id_files_id_fk" FOREIGN KEY ("photo_file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "athletes_tenant_document_uq" ON "athletes" USING btree ("tenant_id","document_type","document_number");
CREATE UNIQUE INDEX IF NOT EXISTS "athletes_tenant_email_uq" ON "athletes" USING btree ("tenant_id","email") WHERE "email" is not null;
CREATE INDEX IF NOT EXISTS "athletes_tenant_name_idx" ON "athletes" USING btree ("tenant_id","last_name","first_name");

CREATE TABLE IF NOT EXISTS "athlete_guardians" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "athlete_id" uuid NOT NULL,
  "full_name" varchar(160) NOT NULL,
  "relationship" varchar(40) NOT NULL,
  "phone" varchar(30) NOT NULL,
  "email" citext,
  "document_number" varchar(40),
  "is_primary" boolean DEFAULT false NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "athlete_guardians" ADD CONSTRAINT "athlete_guardians_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "athlete_guardians" ADD CONSTRAINT "athlete_guardians_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "athlete_guardians_athlete_idx" ON "athlete_guardians" USING btree ("athlete_id");
CREATE UNIQUE INDEX IF NOT EXISTS "athlete_guardians_primary_uq" ON "athlete_guardians" USING btree ("athlete_id") WHERE "is_primary";

CREATE TABLE IF NOT EXISTS "roster_entries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "division_id" uuid NOT NULL,
  "athlete_id" uuid NOT NULL,
  "jersey_number" smallint,
  "position_id" uuid,
  "joined_on" date NOT NULL,
  "left_on" date,
  "status" "roster_status" DEFAULT 'active' NOT NULL,
  "is_billing_primary" boolean DEFAULT false NOT NULL,
  "is_guest" boolean DEFAULT false NOT NULL,
  "notes" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "roster_dates_chk" CHECK ("left_on" is null or "left_on" >= "joined_on"),
  CONSTRAINT "roster_jersey_chk" CHECK ("jersey_number" is null or "jersey_number" between 0 and 999)
);
DO $$ BEGIN ALTER TABLE "roster_entries" ADD CONSTRAINT "roster_entries_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "roster_entries" ADD CONSTRAINT "roster_entries_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "roster_entries" ADD CONSTRAINT "roster_entries_division_id_divisions_id_fk" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "roster_entries" ADD CONSTRAINT "roster_entries_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "roster_entries" ADD CONSTRAINT "roster_entries_position_id_discipline_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."discipline_positions"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "roster_active_uq" ON "roster_entries" USING btree ("division_id","athlete_id") WHERE "left_on" is null;
CREATE UNIQUE INDEX IF NOT EXISTS "roster_jersey_uq" ON "roster_entries" USING btree ("division_id","jersey_number") WHERE "left_on" is null and "jersey_number" is not null;
CREATE UNIQUE INDEX IF NOT EXISTS "roster_billing_primary_uq" ON "roster_entries" USING btree ("club_id","athlete_id") WHERE "is_billing_primary" and "left_on" is null;
CREATE INDEX IF NOT EXISTS "roster_athlete_idx" ON "roster_entries" USING btree ("athlete_id");
CREATE INDEX IF NOT EXISTS "roster_club_division_idx" ON "roster_entries" USING btree ("club_id","division_id");

CREATE TABLE IF NOT EXISTS "seasons" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "name" varchar(60) NOT NULL,
  "starts_on" date NOT NULL,
  "ends_on" date NOT NULL,
  "status" "season_status" DEFAULT 'planned' NOT NULL,
  "closed_at" timestamptz,
  "closed_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "seasons_dates_chk" CHECK ("ends_on" >= "starts_on")
);
DO $$ BEGIN ALTER TABLE "seasons" ADD CONSTRAINT "seasons_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "seasons" ADD CONSTRAINT "seasons_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "seasons" ADD CONSTRAINT "seasons_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "seasons_club_name_uq" ON "seasons" USING btree ("club_id","name");

CREATE TABLE IF NOT EXISTS "opponents" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "name" varchar(120) NOT NULL,
  "short_name" varchar(30),
  "logo_file_id" uuid,
  "city" varchar(80),
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "opponents" ADD CONSTRAINT "opponents_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "opponents" ADD CONSTRAINT "opponents_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "opponents" ADD CONSTRAINT "opponents_logo_file_id_files_id_fk" FOREIGN KEY ("logo_file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "opponents_club_name_uq" ON "opponents" USING btree ("club_id","name");

CREATE TABLE IF NOT EXISTS "competitions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "season_id" uuid NOT NULL,
  "division_id" uuid NOT NULL,
  "name" varchar(120) NOT NULL,
  "organizer" varchar(120),
  "format" "competition_format" NOT NULL,
  "points_win" smallint DEFAULT 3 NOT NULL,
  "points_draw" smallint DEFAULT 1 NOT NULL,
  "points_loss" smallint DEFAULT 0 NOT NULL,
  "tiebreakers" text[] DEFAULT '{points,goal_diff,goals_for,head_to_head}'::text[] NOT NULL,
  "status" "competition_status" DEFAULT 'planned' NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "competitions" ADD CONSTRAINT "competitions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "competitions" ADD CONSTRAINT "competitions_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "competitions" ADD CONSTRAINT "competitions_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "competitions" ADD CONSTRAINT "competitions_division_id_divisions_id_fk" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "competitions_season_division_name_uq" ON "competitions" USING btree ("season_id","division_id","name");
CREATE INDEX IF NOT EXISTS "competitions_club_season_idx" ON "competitions" USING btree ("club_id","season_id");

CREATE TABLE IF NOT EXISTS "competition_stages" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "competition_id" uuid NOT NULL,
  "name" varchar(60) NOT NULL,
  "type" "stage_type" NOT NULL,
  "sequence" smallint NOT NULL,
  "legs" smallint DEFAULT 1 NOT NULL,
  "advance_count" smallint,
  CONSTRAINT "competition_stages_legs_chk" CHECK ("legs" in (1,2))
);
DO $$ BEGIN ALTER TABLE "competition_stages" ADD CONSTRAINT "competition_stages_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "competition_stages_seq_uq" ON "competition_stages" USING btree ("competition_id","sequence");

CREATE TABLE IF NOT EXISTS "competition_teams" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "competition_id" uuid NOT NULL,
  "is_own_club" boolean DEFAULT false NOT NULL,
  "opponent_id" uuid,
  CONSTRAINT "competition_teams_kind_chk" CHECK (("is_own_club" and "opponent_id" is null) or (not "is_own_club" and "opponent_id" is not null))
);
DO $$ BEGIN ALTER TABLE "competition_teams" ADD CONSTRAINT "competition_teams_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "competition_teams" ADD CONSTRAINT "competition_teams_opponent_id_opponents_id_fk" FOREIGN KEY ("opponent_id") REFERENCES "public"."opponents"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "competition_teams_opponent_uq" ON "competition_teams" USING btree ("competition_id","opponent_id") WHERE "opponent_id" is not null;
CREATE UNIQUE INDEX IF NOT EXISTS "competition_teams_own_uq" ON "competition_teams" USING btree ("competition_id") WHERE "is_own_club";

CREATE TABLE IF NOT EXISTS "stage_team_groups" (
  "stage_id" uuid NOT NULL,
  "team_id" uuid NOT NULL,
  "group_name" varchar(10),
  "seed" smallint,
  PRIMARY KEY ("stage_id","team_id")
);
DO $$ BEGIN ALTER TABLE "stage_team_groups" ADD CONSTRAINT "stage_team_groups_stage_id_competition_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."competition_stages"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "stage_team_groups" ADD CONSTRAINT "stage_team_groups_team_id_competition_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."competition_teams"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS "matches" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "season_id" uuid NOT NULL,
  "division_id" uuid NOT NULL,
  "competition_id" uuid NOT NULL,
  "stage_id" uuid,
  "round_label" varchar(40),
  "matchday" smallint,
  "home_team_id" uuid NOT NULL,
  "away_team_id" uuid NOT NULL,
  "is_own_match" boolean NOT NULL,
  "venue_id" uuid,
  "venue_text" varchar(160),
  "scheduled_at" timestamptz,
  "duration_minutes" smallint,
  "status" "match_status" DEFAULT 'scheduled' NOT NULL,
  "home_score" smallint,
  "away_score" smallint,
  "home_penalties" smallint,
  "away_penalties" smallint,
  "tie_key" varchar(40),
  "leg" smallint,
  "bracket_position" smallint,
  "formation" varchar(20),
  "notes" text,
  "finished_at" timestamptz,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "matches_teams_chk" CHECK ("home_team_id" <> "away_team_id"),
  CONSTRAINT "matches_scores_chk" CHECK (coalesce("home_score",0) >= 0 and coalesce("away_score",0) >= 0),
  CONSTRAINT "matches_penalties_chk" CHECK (coalesce("home_penalties",0) >= 0 and coalesce("away_penalties",0) >= 0)
);
DO $$ BEGIN ALTER TABLE "matches" ADD CONSTRAINT "matches_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "matches" ADD CONSTRAINT "matches_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "matches" ADD CONSTRAINT "matches_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "matches" ADD CONSTRAINT "matches_division_id_divisions_id_fk" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "matches" ADD CONSTRAINT "matches_competition_id_competitions_id_fk" FOREIGN KEY ("competition_id") REFERENCES "public"."competitions"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "matches" ADD CONSTRAINT "matches_stage_id_competition_stages_id_fk" FOREIGN KEY ("stage_id") REFERENCES "public"."competition_stages"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "matches" ADD CONSTRAINT "matches_home_team_id_competition_teams_id_fk" FOREIGN KEY ("home_team_id") REFERENCES "public"."competition_teams"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "matches" ADD CONSTRAINT "matches_away_team_id_competition_teams_id_fk" FOREIGN KEY ("away_team_id") REFERENCES "public"."competition_teams"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "matches" ADD CONSTRAINT "matches_venue_id_venues_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venues"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "matches_club_scheduled_idx" ON "matches" USING btree ("club_id","scheduled_at");
CREATE INDEX IF NOT EXISTS "matches_competition_idx" ON "matches" USING btree ("competition_id");
CREATE INDEX IF NOT EXISTS "matches_division_season_idx" ON "matches" USING btree ("division_id","season_id");
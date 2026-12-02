DO $$ BEGIN CREATE TYPE "public"."competition_team_status" AS ENUM('active','relegated','promoted'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."competition_team_source" AS ENUM('manual','copied','promoted'); EXCEPTION WHEN duplicate_object THEN null; END $$;

ALTER TABLE "competitions" ADD COLUMN IF NOT EXISTS "team_count" smallint;
ALTER TABLE "competitions" ADD COLUMN IF NOT EXISTS "group_count" smallint;
ALTER TABLE "competitions" ADD COLUMN IF NOT EXISTS "prizes" jsonb DEFAULT '[]'::jsonb NOT NULL;
ALTER TABLE "competitions" ADD COLUMN IF NOT EXISTS "relegations" jsonb;
ALTER TABLE "competitions" ADD COLUMN IF NOT EXISTS "qualifiers" smallint;
ALTER TABLE "competitions" ADD COLUMN IF NOT EXISTS "bracket_pairs" jsonb DEFAULT '[]'::jsonb NOT NULL;

ALTER TABLE "competition_teams" ADD COLUMN IF NOT EXISTS "status" "competition_team_status" DEFAULT 'active' NOT NULL;
ALTER TABLE "competition_teams" ADD COLUMN IF NOT EXISTS "source" "competition_team_source" DEFAULT 'manual' NOT NULL;
ALTER TABLE "competition_teams" ADD COLUMN IF NOT EXISTS "carried_from_id" uuid;
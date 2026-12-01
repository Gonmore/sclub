DO $$ BEGIN CREATE TYPE "public"."condition_status" AS ENUM('active','chronic','resolved'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."injury_context" AS ENUM('match','training','other'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."injury_severity" AS ENUM('minor','moderate','severe'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."injury_status" AS ENUM('active','rehab','cleared'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."medical_doc_type" AS ENUM('xray','mri','ultrasound','ct','lab','report','other'); EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS "medical_profiles" (
  "athlete_id" uuid PRIMARY KEY NOT NULL,
  "tenant_id" uuid NOT NULL,
  "blood_type" varchar(5),
  "allergies" text,
  "chronic_conditions" text,
  "current_medications" text,
  "surgeries" text,
  "family_history" text,
  "insurance_info" text,
  "emergency_contact" text,
  "notes" text,
  "updated_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "medical_profiles" ADD CONSTRAINT "medical_profiles_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "medical_profiles" ADD CONSTRAINT "medical_profiles_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "medical_profiles" ADD CONSTRAINT "medical_profiles_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS "medical_conditions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "athlete_id" uuid NOT NULL,
  "name" varchar(160) NOT NULL,
  "diagnosed_on" date NOT NULL,
  "resolved_on" date,
  "status" "condition_status" DEFAULT 'active' NOT NULL,
  "notes" text,
  "recorded_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "medical_conditions_dates_chk" CHECK ("resolved_on" is null or "resolved_on" >= "diagnosed_on")
);
DO $$ BEGIN ALTER TABLE "medical_conditions" ADD CONSTRAINT "medical_conditions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "medical_conditions" ADD CONSTRAINT "medical_conditions_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "medical_conditions" ADD CONSTRAINT "medical_conditions_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "medical_conditions_athlete_idx" ON "medical_conditions" USING btree ("athlete_id");

CREATE TABLE IF NOT EXISTS "injuries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "athlete_id" uuid NOT NULL,
  "occurred_on" date NOT NULL,
  "context" "injury_context" NOT NULL,
  "match_id" uuid,
  "body_part" varchar(60) NOT NULL,
  "side" varchar(10),
  "injury_type" varchar(80) NOT NULL,
  "diagnosis" text,
  "severity" "injury_severity" NOT NULL,
  "estimated_days_out" smallint,
  "expected_return_on" date,
  "cleared_on" date,
  "status" "injury_status" DEFAULT 'active' NOT NULL,
  "reported_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "injuries" ADD CONSTRAINT "injuries_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "injuries" ADD CONSTRAINT "injuries_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "injuries" ADD CONSTRAINT "injuries_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "injuries" ADD CONSTRAINT "injuries_reported_by_users_id_fk" FOREIGN KEY ("reported_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "injuries_athlete_idx" ON "injuries" USING btree ("athlete_id");

CREATE TABLE IF NOT EXISTS "treatments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "athlete_id" uuid NOT NULL,
  "injury_id" uuid,
  "name" varchar(160) NOT NULL,
  "started_on" date NOT NULL,
  "ends_on" date,
  "notes" text,
  "recorded_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "treatments" ADD CONSTRAINT "treatments_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "treatments" ADD CONSTRAINT "treatments_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "treatments" ADD CONSTRAINT "treatments_injury_id_injuries_id_fk" FOREIGN KEY ("injury_id") REFERENCES "public"."injuries"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "treatments" ADD CONSTRAINT "treatments_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "treatments_athlete_idx" ON "treatments" USING btree ("athlete_id");

CREATE TABLE IF NOT EXISTS "medical_documents" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "athlete_id" uuid NOT NULL,
  "file_id" uuid NOT NULL,
  "doc_type" "medical_doc_type" NOT NULL,
  "title" varchar(160) NOT NULL,
  "recorded_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "medical_documents" ADD CONSTRAINT "medical_documents_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "medical_documents" ADD CONSTRAINT "medical_documents_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "medical_documents" ADD CONSTRAINT "medical_documents_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "medical_documents" ADD CONSTRAINT "medical_documents_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "medical_documents_athlete_idx" ON "medical_documents" USING btree ("athlete_id");

CREATE TABLE IF NOT EXISTS "anthropometrics" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "athlete_id" uuid NOT NULL,
  "measured_on" date NOT NULL,
  "height_cm" numeric(5,1),
  "weight_kg" numeric(5,2),
  "body_fat_pct" numeric(5,2),
  "notes" text,
  "recorded_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "anthropometrics" ADD CONSTRAINT "anthropometrics_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "anthropometrics" ADD CONSTRAINT "anthropometrics_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "anthropometrics" ADD CONSTRAINT "anthropometrics_recorded_by_users_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "anthropometrics_athlete_idx" ON "anthropometrics" USING btree ("athlete_id");
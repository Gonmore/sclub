DO $$ BEGIN CREATE TYPE "public"."file_purpose" AS ENUM('club_logo','opponent_logo','athlete_photo','staff_photo','absence_attachment','medical_document','finance_attachment','sponsorship_contract','other'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."file_status" AS ENUM('pending','ready','deleted'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."module_code" AS ENUM('attendance','finance','history'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."club_status" AS ENUM('active','archived'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."branch" AS ENUM('male','female','mixed'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."division_kind" AS ENUM('school','youth','reserve','senior'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."person_status" AS ENUM('active','inactive'); EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS "disciplines" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid,
  "code" varchar(40) NOT NULL,
  "name" varchar(80) NOT NULL,
  "periods" jsonb NOT NULL,
  "players_on_field" smallint NOT NULL,
  "max_callups" smallint NOT NULL,
  "max_substitutions" smallint,
  "tracks_minutes" boolean DEFAULT true NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "disciplines_players_chk" CHECK ("players_on_field" > 0 and "max_callups" >= "players_on_field")
);
DO $$ BEGIN ALTER TABLE "disciplines" ADD CONSTRAINT "disciplines_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "disciplines_scope_code_uq" ON "disciplines" USING btree ("tenant_id","code") NULLS NOT DISTINCT;

CREATE TABLE IF NOT EXISTS "discipline_positions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "discipline_id" uuid NOT NULL,
  "code" varchar(20) NOT NULL,
  "name" varchar(60) NOT NULL,
  "line" varchar(20),
  "sort_order" smallint DEFAULT 0 NOT NULL
);
DO $$ BEGIN ALTER TABLE "discipline_positions" ADD CONSTRAINT "discipline_positions_discipline_id_disciplines_id_fk" FOREIGN KEY ("discipline_id") REFERENCES "public"."disciplines"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "discipline_positions_uq" ON "discipline_positions" USING btree ("discipline_id","code");

CREATE TABLE IF NOT EXISTS "discipline_event_types" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "discipline_id" uuid NOT NULL,
  "code" varchar(40) NOT NULL,
  "name" varchar(80) NOT NULL,
  "stat_key" varchar(40) NOT NULL,
  "related_role" varchar(20),
  "removes_player" boolean DEFAULT false NOT NULL,
  "icon" varchar(40),
  "sort_order" smallint DEFAULT 0 NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL
);
DO $$ BEGIN ALTER TABLE "discipline_event_types" ADD CONSTRAINT "discipline_event_types_discipline_id_disciplines_id_fk" FOREIGN KEY ("discipline_id") REFERENCES "public"."disciplines"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "discipline_event_types_uq" ON "discipline_event_types" USING btree ("discipline_id","code");

CREATE TABLE IF NOT EXISTS "discipline_formations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "discipline_id" uuid NOT NULL,
  "name" varchar(20) NOT NULL,
  "slots" jsonb NOT NULL
);
DO $$ BEGIN ALTER TABLE "discipline_formations" ADD CONSTRAINT "discipline_formations_discipline_id_disciplines_id_fk" FOREIGN KEY ("discipline_id") REFERENCES "public"."disciplines"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "discipline_formations_uq" ON "discipline_formations" USING btree ("discipline_id","name");

CREATE TABLE IF NOT EXISTS "files" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid,
  "purpose" "file_purpose" NOT NULL,
  "bucket" varchar(63) NOT NULL,
  "object_key" text NOT NULL,
  "original_name" varchar(255) NOT NULL,
  "mime_type" varchar(100) NOT NULL,
  "size_bytes" bigint NOT NULL,
  "status" "file_status" DEFAULT 'pending' NOT NULL,
  "uploaded_by_user_id" uuid,
  "uploaded_by_athlete_id" uuid,
  "confirmed_at" timestamptz,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "files_size_chk" CHECK ("size_bytes" > 0)
);
DO $$ BEGIN ALTER TABLE "files" ADD CONSTRAINT "files_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "files" ADD CONSTRAINT "files_uploaded_by_user_id_users_id_fk" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "files_object_key_uq" ON "files" USING btree ("object_key");
CREATE INDEX IF NOT EXISTS "files_tenant_purpose_idx" ON "files" USING btree ("tenant_id","purpose");

CREATE TABLE IF NOT EXISTS "clubs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "discipline_id" uuid NOT NULL,
  "name" varchar(120) NOT NULL,
  "short_name" varchar(30),
  "slug" varchar(80) NOT NULL,
  "logo_file_id" uuid,
  "primary_color" char(7),
  "secondary_color" char(7),
  "city" varchar(80),
  "founded_on" date,
  "status" "club_status" DEFAULT 'active' NOT NULL,
  "archived_at" timestamptz,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "clubs_colors_chk" CHECK (("primary_color" is null or "primary_color" ~ '^#[0-9A-Fa-f]{6}$') and ("secondary_color" is null or "secondary_color" ~ '^#[0-9A-Fa-f]{6}$'))
);
DO $$ BEGIN ALTER TABLE "clubs" ADD CONSTRAINT "clubs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "clubs" ADD CONSTRAINT "clubs_discipline_id_disciplines_id_fk" FOREIGN KEY ("discipline_id") REFERENCES "public"."disciplines"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "clubs" ADD CONSTRAINT "clubs_logo_file_id_files_id_fk" FOREIGN KEY ("logo_file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "clubs_tenant_slug_uq" ON "clubs" USING btree ("tenant_id","slug");
CREATE INDEX IF NOT EXISTS "clubs_tenant_status_idx" ON "clubs" USING btree ("tenant_id","status");

DO $$ BEGIN ALTER TABLE "files" ADD CONSTRAINT "files_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS "club_modules" (
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "module" "module_code" NOT NULL,
  "enabled_at" timestamptz DEFAULT now() NOT NULL,
  "enabled_by" uuid,
  PRIMARY KEY ("club_id","module")
);
DO $$ BEGIN ALTER TABLE "club_modules" ADD CONSTRAINT "club_modules_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "club_modules" ADD CONSTRAINT "club_modules_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "club_modules" ADD CONSTRAINT "club_modules_enabled_by_users_id_fk" FOREIGN KEY ("enabled_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS "divisions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "branch" "branch" NOT NULL,
  "name" varchar(60) NOT NULL,
  "kind" "division_kind" NOT NULL,
  "category_code" varchar(20),
  "birth_year_from" smallint,
  "birth_year_to" smallint,
  "sort_order" smallint DEFAULT 0 NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "divisions_birth_years_chk" CHECK ("birth_year_from" is null or "birth_year_to" is null or "birth_year_from" <= "birth_year_to")
);
DO $$ BEGIN ALTER TABLE "divisions" ADD CONSTRAINT "divisions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "divisions" ADD CONSTRAINT "divisions_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "divisions_club_branch_name_uq" ON "divisions" USING btree ("club_id","branch","name");
CREATE INDEX IF NOT EXISTS "divisions_club_idx" ON "divisions" USING btree ("club_id");

CREATE TABLE IF NOT EXISTS "venues" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "name" varchar(120) NOT NULL,
  "address" text,
  "latitude" numeric(9,6),
  "longitude" numeric(9,6),
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "venues" ADD CONSTRAINT "venues_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "venues" ADD CONSTRAINT "venues_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "venues_club_name_uq" ON "venues" USING btree ("club_id","name");

CREATE TABLE IF NOT EXISTS "staff_roles" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "code" varchar(40) NOT NULL,
  "name" varchar(80) NOT NULL,
  "permissions" text[] DEFAULT '{}'::text[] NOT NULL,
  "is_system" boolean DEFAULT false NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "staff_roles" ADD CONSTRAINT "staff_roles_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "staff_roles_tenant_code_uq" ON "staff_roles" USING btree ("tenant_id","code");

CREATE TABLE IF NOT EXISTS "staff_members" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "user_id" uuid,
  "first_name" varchar(80) NOT NULL,
  "last_name" varchar(80) NOT NULL,
  "document_number" varchar(40),
  "email" citext NOT NULL,
  "phone" varchar(30),
  "photo_file_id" uuid,
  "license_info" text,
  "is_club_admin" boolean DEFAULT false NOT NULL,
  "status" "person_status" DEFAULT 'active' NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "staff_members" ADD CONSTRAINT "staff_members_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "staff_members" ADD CONSTRAINT "staff_members_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "staff_members" ADD CONSTRAINT "staff_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "staff_members" ADD CONSTRAINT "staff_members_photo_file_id_files_id_fk" FOREIGN KEY ("photo_file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "staff_members_club_email_uq" ON "staff_members" USING btree ("club_id","email");
CREATE INDEX IF NOT EXISTS "staff_members_user_idx" ON "staff_members" USING btree ("user_id");
CREATE INDEX IF NOT EXISTS "staff_members_tenant_email_idx" ON "staff_members" USING btree ("tenant_id","email");

CREATE TABLE IF NOT EXISTS "staff_assignments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "staff_member_id" uuid NOT NULL,
  "division_id" uuid NOT NULL,
  "staff_role_id" uuid NOT NULL,
  "starts_on" date NOT NULL,
  "ends_on" date,
  "is_head" boolean DEFAULT false NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "staff_assignments_dates_chk" CHECK ("ends_on" is null or "ends_on" >= "starts_on")
);
DO $$ BEGIN ALTER TABLE "staff_assignments" ADD CONSTRAINT "staff_assignments_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "staff_assignments" ADD CONSTRAINT "staff_assignments_staff_member_id_staff_members_id_fk" FOREIGN KEY ("staff_member_id") REFERENCES "public"."staff_members"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "staff_assignments" ADD CONSTRAINT "staff_assignments_division_id_divisions_id_fk" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "staff_assignments" ADD CONSTRAINT "staff_assignments_staff_role_id_staff_roles_id_fk" FOREIGN KEY ("staff_role_id") REFERENCES "public"."staff_roles"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "staff_assignments_active_uq" ON "staff_assignments" USING btree ("staff_member_id","division_id","staff_role_id") WHERE "ends_on" is null;
CREATE INDEX IF NOT EXISTS "staff_assignments_division_idx" ON "staff_assignments" USING btree ("division_id");
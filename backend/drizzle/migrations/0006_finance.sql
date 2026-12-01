DO $$ BEGIN CREATE TYPE "public"."finance_direction" AS ENUM('income','expense'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."finance_source_type" AS ENUM('manual','fee_payment','salary_payment','inventory_lot','sponsorship','transfer'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."charge_status" AS ENUM('pending','partial','paid','waived','cancelled'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."payment_method" AS ENUM('cash','bank_transfer','qr','card','other'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."finance_exception_type" AS ENUM('scholarship','salary','mixed'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."payee_type" AS ENUM('athlete','staff'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."contract_status" AS ENUM('active','suspended','ended'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."recurrence" AS ENUM('once','monthly','quarterly','yearly'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."sponsorship_status" AS ENUM('active','ended','cancelled'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."installment_status" AS ENUM('pending','received','cancelled'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."transfer_direction" AS ENUM('in','out'); EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS "finance_categories" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "direction" "finance_direction" NOT NULL,
  "code" varchar(40) NOT NULL,
  "name" varchar(80) NOT NULL,
  "is_system" boolean DEFAULT false NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "finance_categories" ADD CONSTRAINT "finance_categories_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "finance_categories_uq" ON "finance_categories" USING btree ("tenant_id","direction","code");

CREATE TABLE IF NOT EXISTS "finance_transactions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "division_id" uuid,
  "season_id" uuid,
  "direction" "finance_direction" NOT NULL,
  "category_id" uuid NOT NULL,
  "amount" numeric(14,2) NOT NULL,
  "currency" char(3) NOT NULL,
  "occurred_on" date NOT NULL,
  "description" varchar(255) NOT NULL,
  "counterparty" varchar(160),
  "source_type" "finance_source_type" DEFAULT 'manual' NOT NULL,
  "source_id" uuid,
  "attachment_file_id" uuid,
  "created_by" uuid,
  "voided_at" timestamptz,
  "voided_by" uuid,
  "void_reason" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "finance_tx_amount_chk" CHECK ("amount" > 0),
  CONSTRAINT "finance_tx_void_chk" CHECK ("voided_at" is null or "void_reason" is not null)
);
DO $$ BEGIN ALTER TABLE "finance_transactions" ADD CONSTRAINT "finance_transactions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "finance_transactions" ADD CONSTRAINT "finance_transactions_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "finance_transactions" ADD CONSTRAINT "finance_transactions_division_id_divisions_id_fk" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "finance_transactions" ADD CONSTRAINT "finance_transactions_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "finance_transactions" ADD CONSTRAINT "finance_transactions_category_id_finance_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."finance_categories"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "finance_transactions" ADD CONSTRAINT "finance_transactions_attachment_file_id_files_id_fk" FOREIGN KEY ("attachment_file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "finance_transactions" ADD CONSTRAINT "finance_transactions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "finance_transactions" ADD CONSTRAINT "finance_transactions_voided_by_users_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "finance_tx_source_uq" ON "finance_transactions" USING btree ("source_type","source_id") WHERE "source_id" is not null and "voided_at" is null;
CREATE INDEX IF NOT EXISTS "finance_tx_club_date_idx" ON "finance_transactions" USING btree ("club_id","occurred_on");
CREATE INDEX IF NOT EXISTS "finance_tx_category_idx" ON "finance_transactions" USING btree ("category_id");

CREATE TABLE IF NOT EXISTS "fee_plans" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "division_id" uuid NOT NULL,
  "name" varchar(80) NOT NULL,
  "amount" numeric(14,2) NOT NULL,
  "currency" char(3) NOT NULL,
  "due_day" smallint NOT NULL,
  "valid_from" date NOT NULL,
  "valid_to" date,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "fee_plans_amount_chk" CHECK ("amount" >= 0),
  CONSTRAINT "fee_plans_due_day_chk" CHECK ("due_day" between 1 and 28),
  CONSTRAINT "fee_plans_dates_chk" CHECK ("valid_to" is null or "valid_to" >= "valid_from")
);
DO $$ BEGIN ALTER TABLE "fee_plans" ADD CONSTRAINT "fee_plans_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "fee_plans" ADD CONSTRAINT "fee_plans_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "fee_plans" ADD CONSTRAINT "fee_plans_division_id_divisions_id_fk" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "fee_plans_division_idx" ON "fee_plans" USING btree ("division_id");

CREATE TABLE IF NOT EXISTS "salary_contracts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "payee_type" "payee_type" NOT NULL,
  "athlete_id" uuid,
  "staff_member_id" uuid,
  "division_id" uuid,
  "amount" numeric(14,2) NOT NULL,
  "currency" char(3) NOT NULL,
  "pay_day" smallint NOT NULL,
  "valid_from" date NOT NULL,
  "valid_to" date,
  "status" "contract_status" DEFAULT 'active' NOT NULL,
  "notes" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "salary_contracts_payee_chk" CHECK (("payee_type" = 'athlete' and "athlete_id" is not null and "staff_member_id" is null) or ("payee_type" = 'staff' and "staff_member_id" is not null and "athlete_id" is null)),
  CONSTRAINT "salary_contracts_amount_chk" CHECK ("amount" > 0 and "pay_day" between 1 and 28),
  CONSTRAINT "salary_contracts_dates_chk" CHECK ("valid_to" is null or "valid_to" >= "valid_from")
);
DO $$ BEGIN ALTER TABLE "salary_contracts" ADD CONSTRAINT "salary_contracts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "salary_contracts" ADD CONSTRAINT "salary_contracts_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "salary_contracts" ADD CONSTRAINT "salary_contracts_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "salary_contracts" ADD CONSTRAINT "salary_contracts_staff_member_id_staff_members_id_fk" FOREIGN KEY ("staff_member_id") REFERENCES "public"."staff_members"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "salary_contracts" ADD CONSTRAINT "salary_contracts_division_id_divisions_id_fk" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "salary_contracts_club_idx" ON "salary_contracts" USING btree ("club_id","status");

CREATE TABLE IF NOT EXISTS "athlete_finance_exceptions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "athlete_id" uuid NOT NULL,
  "type" "finance_exception_type" NOT NULL,
  "scholarship_percent" numeric(5,2),
  "exempt_fee" boolean DEFAULT false NOT NULL,
  "salary_contract_id" uuid,
  "reason" text NOT NULL,
  "valid_from" date NOT NULL,
  "valid_to" date,
  "approved_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "afe_percent_chk" CHECK ("scholarship_percent" is null or ("scholarship_percent" > 0 and "scholarship_percent" <= 100)),
  CONSTRAINT "afe_type_chk" CHECK (("type" = 'scholarship' and "scholarship_percent" is not null and "salary_contract_id" is null and not "exempt_fee") or ("type" = 'salary' and "salary_contract_id" is not null and "scholarship_percent" is null) or ("type" = 'mixed' and "salary_contract_id" is not null and not "exempt_fee")),
  CONSTRAINT "afe_dates_chk" CHECK ("valid_to" is null or "valid_to" >= "valid_from")
);
DO $$ BEGIN ALTER TABLE "athlete_finance_exceptions" ADD CONSTRAINT "athlete_finance_exceptions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "athlete_finance_exceptions" ADD CONSTRAINT "athlete_finance_exceptions_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "athlete_finance_exceptions" ADD CONSTRAINT "athlete_finance_exceptions_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "athlete_finance_exceptions" ADD CONSTRAINT "athlete_finance_exceptions_salary_contract_id_salary_contracts_id_fk" FOREIGN KEY ("salary_contract_id") REFERENCES "public"."salary_contracts"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "athlete_finance_exceptions" ADD CONSTRAINT "athlete_finance_exceptions_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "afe_athlete_idx" ON "athlete_finance_exceptions" USING btree ("athlete_id");

CREATE TABLE IF NOT EXISTS "fee_charges" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "division_id" uuid NOT NULL,
  "athlete_id" uuid NOT NULL,
  "fee_plan_id" uuid NOT NULL,
  "exception_id" uuid,
  "period" char(7) NOT NULL,
  "base_amount" numeric(14,2) NOT NULL,
  "discount_amount" numeric(14,2) DEFAULT 0 NOT NULL,
  "amount_due" numeric(14,2) GENERATED ALWAYS AS ("base_amount" - "discount_amount") STORED,
  "amount_paid" numeric(14,2) DEFAULT 0 NOT NULL,
  "due_date" date NOT NULL,
  "status" "charge_status" DEFAULT 'pending' NOT NULL,
  "waived_reason" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "fee_charges_period_chk" CHECK ("period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  CONSTRAINT "fee_charges_amounts_chk" CHECK ("base_amount" >= 0 and "discount_amount" >= 0 and "discount_amount" <= "base_amount" and "amount_paid" >= 0 and "amount_paid" <= "base_amount" - "discount_amount")
);
DO $$ BEGIN ALTER TABLE "fee_charges" ADD CONSTRAINT "fee_charges_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "fee_charges" ADD CONSTRAINT "fee_charges_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "fee_charges" ADD CONSTRAINT "fee_charges_division_id_divisions_id_fk" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "fee_charges" ADD CONSTRAINT "fee_charges_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "fee_charges" ADD CONSTRAINT "fee_charges_fee_plan_id_fee_plans_id_fk" FOREIGN KEY ("fee_plan_id") REFERENCES "public"."fee_plans"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "fee_charges" ADD CONSTRAINT "fee_charges_exception_id_athlete_finance_exceptions_id_fk" FOREIGN KEY ("exception_id") REFERENCES "public"."athlete_finance_exceptions"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "fee_charges_club_athlete_period_uq" ON "fee_charges" USING btree ("club_id","athlete_id","period");
CREATE INDEX IF NOT EXISTS "fee_charges_club_period_status_idx" ON "fee_charges" USING btree ("club_id","period","status");

CREATE TABLE IF NOT EXISTS "fee_payments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "charge_id" uuid NOT NULL,
  "amount" numeric(14,2) NOT NULL,
  "method" "payment_method" NOT NULL,
  "paid_at" timestamptz NOT NULL,
  "reference" varchar(80),
  "receipt_number" varchar(30),
  "received_by" uuid,
  "voided_at" timestamptz,
  "void_reason" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "fee_payments_amount_chk" CHECK ("amount" > 0)
);
DO $$ BEGIN ALTER TABLE "fee_payments" ADD CONSTRAINT "fee_payments_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "fee_payments" ADD CONSTRAINT "fee_payments_charge_id_fee_charges_id_fk" FOREIGN KEY ("charge_id") REFERENCES "public"."fee_charges"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "fee_payments" ADD CONSTRAINT "fee_payments_received_by_users_id_fk" FOREIGN KEY ("received_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "fee_payments_charge_idx" ON "fee_payments" USING btree ("charge_id");
CREATE UNIQUE INDEX IF NOT EXISTS "fee_payments_receipt_uq" ON "fee_payments" USING btree ("tenant_id","receipt_number") WHERE "receipt_number" is not null;

CREATE TABLE IF NOT EXISTS "salary_payables" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "contract_id" uuid NOT NULL,
  "period" char(7) NOT NULL,
  "amount_due" numeric(14,2) NOT NULL,
  "amount_paid" numeric(14,2) DEFAULT 0 NOT NULL,
  "due_date" date NOT NULL,
  "status" "charge_status" DEFAULT 'pending' NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "salary_payables_amounts_chk" CHECK ("amount_due" >= 0 and "amount_paid" >= 0 and "amount_paid" <= "amount_due")
);
DO $$ BEGIN ALTER TABLE "salary_payables" ADD CONSTRAINT "salary_payables_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "salary_payables" ADD CONSTRAINT "salary_payables_contract_id_salary_contracts_id_fk" FOREIGN KEY ("contract_id") REFERENCES "public"."salary_contracts"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "salary_payables_contract_period_uq" ON "salary_payables" USING btree ("contract_id","period");

CREATE TABLE IF NOT EXISTS "salary_payments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "payable_id" uuid NOT NULL,
  "amount" numeric(14,2) NOT NULL,
  "method" "payment_method" NOT NULL,
  "paid_at" timestamptz NOT NULL,
  "reference" varchar(80),
  "paid_by" uuid,
  "voided_at" timestamptz,
  "void_reason" text,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "salary_payments_amount_chk" CHECK ("amount" > 0)
);
DO $$ BEGIN ALTER TABLE "salary_payments" ADD CONSTRAINT "salary_payments_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "salary_payments" ADD CONSTRAINT "salary_payments_payable_id_salary_payables_id_fk" FOREIGN KEY ("payable_id") REFERENCES "public"."salary_payables"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "salary_payments" ADD CONSTRAINT "salary_payments_paid_by_users_id_fk" FOREIGN KEY ("paid_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "salary_payments_payable_idx" ON "salary_payments" USING btree ("payable_id");

CREATE TABLE IF NOT EXISTS "sponsorships" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "sponsor_name" varchar(160) NOT NULL,
  "description" text,
  "amount" numeric(14,2) NOT NULL,
  "currency" char(3) NOT NULL,
  "recurrence" "recurrence" NOT NULL,
  "starts_on" date NOT NULL,
  "ends_on" date,
  "status" "sponsorship_status" DEFAULT 'active' NOT NULL,
  "contract_file_id" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "sponsorships_amount_chk" CHECK ("amount" > 0),
  CONSTRAINT "sponsorships_dates_chk" CHECK ("ends_on" is null or "ends_on" >= "starts_on")
);
DO $$ BEGIN ALTER TABLE "sponsorships" ADD CONSTRAINT "sponsorships_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "sponsorships" ADD CONSTRAINT "sponsorships_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "sponsorships" ADD CONSTRAINT "sponsorships_contract_file_id_files_id_fk" FOREIGN KEY ("contract_file_id") REFERENCES "public"."files"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "sponsorships_club_idx" ON "sponsorships" USING btree ("club_id","status");

CREATE TABLE IF NOT EXISTS "sponsorship_installments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "sponsorship_id" uuid NOT NULL,
  "due_on" date NOT NULL,
  "amount" numeric(14,2) NOT NULL,
  "status" "installment_status" DEFAULT 'pending' NOT NULL,
  "received_at" timestamptz,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "sponsorship_installments" ADD CONSTRAINT "sponsorship_installments_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "sponsorship_installments" ADD CONSTRAINT "sponsorship_installments_sponsorship_id_sponsorships_id_fk" FOREIGN KEY ("sponsorship_id") REFERENCES "public"."sponsorships"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "sponsorship_installments_uq" ON "sponsorship_installments" USING btree ("sponsorship_id","due_on");

CREATE TABLE IF NOT EXISTS "player_transfers" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "athlete_id" uuid NOT NULL,
  "direction" "transfer_direction" NOT NULL,
  "counterparty_club" varchar(160) NOT NULL,
  "amount" numeric(14,2) NOT NULL,
  "currency" char(3) NOT NULL,
  "transfer_date" date NOT NULL,
  "contract_ref" varchar(80),
  "notes" text,
  "created_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "player_transfers_amount_chk" CHECK ("amount" >= 0)
);
DO $$ BEGIN ALTER TABLE "player_transfers" ADD CONSTRAINT "player_transfers_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "player_transfers" ADD CONSTRAINT "player_transfers_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "player_transfers" ADD CONSTRAINT "player_transfers_athlete_id_athletes_id_fk" FOREIGN KEY ("athlete_id") REFERENCES "public"."athletes"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "player_transfers" ADD CONSTRAINT "player_transfers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "player_transfers_club_date_idx" ON "player_transfers" USING btree ("club_id","transfer_date");

ALTER TABLE "inventory_lots" ADD COLUMN IF NOT EXISTS "finance_transaction_id" uuid REFERENCES "public"."finance_transactions"("id") ON DELETE set null;

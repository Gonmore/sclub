DO $$ BEGIN CREATE TYPE "public"."inventory_kind" AS ENUM('asset','training_material','apparel'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."apparel_variant" AS ENUM('home','away','training','casual','other'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."inventory_movement_type" AS ENUM('initial','lot_in','write_off','loan_out','loan_return','loan_lost','permanent_out','adjustment_in','adjustment_out'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."recipient_type" AS ENUM('staff','athlete','other'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "public"."loan_status" AS ENUM('open','partially_returned','returned','closed_with_loss'); EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS "inventory_categories" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "name" varchar(80) NOT NULL,
  "kind" "inventory_kind" NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "inventory_categories" ADD CONSTRAINT "inventory_categories_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "inventory_categories" ADD CONSTRAINT "inventory_categories_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "inventory_categories_uq" ON "inventory_categories" USING btree ("club_id","kind","name");

CREATE TABLE IF NOT EXISTS "inventory_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "category_id" uuid NOT NULL,
  "sku" varchar(40) NOT NULL,
  "name" varchar(120) NOT NULL,
  "kind" "inventory_kind" NOT NULL,
  "unit" varchar(20) DEFAULT 'un' NOT NULL,
  "size" varchar(20),
  "color" varchar(40),
  "apparel_variant" "apparel_variant",
  "min_stock" smallint DEFAULT 0 NOT NULL,
  "description" text,
  "qty_available" smallint DEFAULT 0 NOT NULL,
  "qty_on_loan" smallint DEFAULT 0 NOT NULL,
  "unit_cost" numeric(14,2),
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "inventory_items_qty_chk" CHECK ("qty_available" >= 0 and "qty_on_loan" >= 0),
  CONSTRAINT "inventory_items_min_chk" CHECK ("min_stock" >= 0)
);
DO $$ BEGIN ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_category_id_inventory_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."inventory_categories"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE UNIQUE INDEX IF NOT EXISTS "inventory_items_sku_uq" ON "inventory_items" USING btree ("club_id","sku");
CREATE INDEX IF NOT EXISTS "inventory_items_club_kind_idx" ON "inventory_items" USING btree ("club_id","kind");

CREATE TABLE IF NOT EXISTS "inventory_lots" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "item_id" uuid NOT NULL,
  "quantity" smallint NOT NULL,
  "unit_cost" numeric(14,2),
  "supplier" varchar(160),
  "document_ref" varchar(80),
  "received_on" date NOT NULL,
  "finance_transaction_id" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "inventory_lots_qty_chk" CHECK ("quantity" > 0)
);
DO $$ BEGIN ALTER TABLE "inventory_lots" ADD CONSTRAINT "inventory_lots_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "inventory_lots" ADD CONSTRAINT "inventory_lots_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "inventory_lots" ADD CONSTRAINT "inventory_lots_item_id_inventory_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."inventory_items"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "inventory_lots_item_idx" ON "inventory_lots" USING btree ("item_id");

CREATE TABLE IF NOT EXISTS "inventory_loans" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "item_id" uuid NOT NULL,
  "quantity" smallint NOT NULL,
  "quantity_returned" smallint DEFAULT 0 NOT NULL,
  "quantity_lost" smallint DEFAULT 0 NOT NULL,
  "recipient_type" "recipient_type" NOT NULL,
  "recipient_id" uuid,
  "division_id" uuid,
  "due_on" date,
  "status" "loan_status" DEFAULT 'open' NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT "inventory_loans_qty_chk" CHECK ("quantity" > 0 and "quantity_returned" >= 0 and "quantity_lost" >= 0 and "quantity_returned" + "quantity_lost" <= "quantity")
);
DO $$ BEGIN ALTER TABLE "inventory_loans" ADD CONSTRAINT "inventory_loans_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "inventory_loans" ADD CONSTRAINT "inventory_loans_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "inventory_loans" ADD CONSTRAINT "inventory_loans_item_id_inventory_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."inventory_items"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "inventory_loans" ADD CONSTRAINT "inventory_loans_division_id_divisions_id_fk" FOREIGN KEY ("division_id") REFERENCES "public"."divisions"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "inventory_loans_item_idx" ON "inventory_loans" USING btree ("item_id");

CREATE TABLE IF NOT EXISTS "inventory_movements" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "item_id" uuid NOT NULL,
  "type" "inventory_movement_type" NOT NULL,
  "quantity" smallint NOT NULL,
  "recipient_type" "recipient_type",
  "recipient_id" uuid,
  "division_id" uuid,
  "loan_id" uuid,
  "reason" text,
  "created_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL
);
DO $$ BEGIN ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_item_id_inventory_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."inventory_items"("id") ON DELETE restrict ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_loan_id_inventory_loans_id_fk" FOREIGN KEY ("loan_id") REFERENCES "public"."inventory_loans"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action; EXCEPTION WHEN duplicate_object THEN null; END $$;
CREATE INDEX IF NOT EXISTS "inventory_movements_item_idx" ON "inventory_movements" USING btree ("item_id","created_at");
CREATE INDEX IF NOT EXISTS "inventory_movements_loan_idx" ON "inventory_movements" USING btree ("loan_id");
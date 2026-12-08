ALTER TYPE "public"."inventory_movement_type" ADD VALUE IF NOT EXISTS 'maintenance_out';
ALTER TYPE "public"."inventory_movement_type" ADD VALUE IF NOT EXISTS 'maintenance_return';

CREATE TABLE IF NOT EXISTS "inventory_maintenances" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL,
  "club_id" uuid NOT NULL,
  "item_id" uuid NOT NULL,
  "quantity" smallint NOT NULL,
  "note" text,
  "started_on" date NOT NULL,
  "return_on" date NOT NULL,
  "returned_at" timestamp with time zone,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "inventory_maint_qty_chk" CHECK ("inventory_maintenances"."quantity" > 0)
);

ALTER TABLE "inventory_movements" ADD COLUMN IF NOT EXISTS "maintenance_id" uuid;

DO $$ BEGIN
 ALTER TABLE "inventory_maintenances" ADD CONSTRAINT "inventory_maintenances_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
 ALTER TABLE "inventory_maintenances" ADD CONSTRAINT "inventory_maintenances_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
 ALTER TABLE "inventory_maintenances" ADD CONSTRAINT "inventory_maintenances_item_id_inventory_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."inventory_items"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
 ALTER TABLE "inventory_maintenances" ADD CONSTRAINT "inventory_maintenances_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN
 ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_maintenance_id_inventory_maintenances_id_fk" FOREIGN KEY ("maintenance_id") REFERENCES "public"."inventory_maintenances"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE INDEX IF NOT EXISTS "inventory_maint_item_idx" ON "inventory_maintenances" USING btree ("item_id");

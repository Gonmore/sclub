ALTER TABLE "divisions" ADD COLUMN IF NOT EXISTS "is_paid" boolean DEFAULT false NOT NULL;
ALTER TABLE "divisions" ADD COLUMN IF NOT EXISTS "monthly_fee" numeric(14, 2);

DO $$ BEGIN
    ALTER TABLE "divisions" ADD CONSTRAINT "divisions_monthly_fee_chk" CHECK ("monthly_fee" is null or "monthly_fee" >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE "athletes" ADD COLUMN IF NOT EXISTS "google_sub" varchar(64);
ALTER TABLE "athletes" ADD COLUMN IF NOT EXISTS "avatar_url" text;
CREATE UNIQUE INDEX IF NOT EXISTS "athletes_tenant_google_sub_uq" ON "athletes" USING btree ("tenant_id","google_sub") WHERE "google_sub" is not null;
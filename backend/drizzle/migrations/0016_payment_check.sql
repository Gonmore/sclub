ALTER TYPE "payment_method" ADD VALUE IF NOT EXISTS 'check';

ALTER TABLE "fee_payments" ADD COLUMN IF NOT EXISTS "attachment_file_id" uuid REFERENCES "files"("id") ON DELETE SET NULL;
ALTER TABLE "salary_payments" ADD COLUMN IF NOT EXISTS "attachment_file_id" uuid REFERENCES "files"("id") ON DELETE SET NULL;
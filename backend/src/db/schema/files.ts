import { sql } from 'drizzle-orm';
import { bigint, check, index, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { pk } from './_shared.js';
import { filePurposeEnum, fileStatusEnum } from './enums.js';
import { users } from './platform.js';
import { tenants } from './tenancy.js';

export const files = pgTable('files', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id'),
  purpose: filePurposeEnum('purpose').notNull(),
  bucket: varchar('bucket', { length: 63 }).notNull(),
  objectKey: text('object_key').notNull(),
  originalName: varchar('original_name', { length: 255 }).notNull(),
  mimeType: varchar('mime_type', { length: 100 }).notNull(),
  sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
  status: fileStatusEnum('status').notNull().default('pending'),
  uploadedByUserId: uuid('uploaded_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  uploadedByAthleteId: uuid('uploaded_by_athlete_id'),
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('files_object_key_uq').on(t.objectKey),
  index('files_tenant_purpose_idx').on(t.tenantId, t.purpose),
  check('files_size_chk', sql`${t.sizeBytes} > 0`),
]);
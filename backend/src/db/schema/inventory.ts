import { sql } from 'drizzle-orm';
import { boolean, check, date, index, numeric, pgTable, smallint, text, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { pk, timestamps, tstz } from './_shared.js';
import { apparelVariantEnum, inventoryKindEnum, inventoryMovementTypeEnum, loanStatusEnum, recipientTypeEnum } from './enums.js';
import { tenants } from './tenancy.js';
import { users } from './platform.js';
import { clubs, divisions } from './clubs.js';

export const inventoryCategories = pgTable('inventory_categories', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 80 }).notNull(),
  kind: inventoryKindEnum('kind').notNull(),
  ...timestamps,
}, (t) => [uniqueIndex('inventory_categories_uq').on(t.clubId, t.kind, t.name)]);

export const inventoryItems = pgTable('inventory_items', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  categoryId: uuid('category_id').notNull().references(() => inventoryCategories.id, { onDelete: 'restrict' }),
  sku: varchar('sku', { length: 40 }).notNull(),
  name: varchar('name', { length: 120 }).notNull(),
  kind: inventoryKindEnum('kind').notNull(),
  unit: varchar('unit', { length: 20 }).notNull().default('un'),
  size: varchar('size', { length: 20 }),
  color: varchar('color', { length: 40 }),
  apparelVariant: apparelVariantEnum('apparel_variant'),
  minStock: smallint('min_stock').notNull().default(0),
  description: text('description'),
  qtyAvailable: smallint('qty_available').notNull().default(0),
  qtyOnLoan: smallint('qty_on_loan').notNull().default(0),
  unitCost: numeric('unit_cost', { precision: 14, scale: 2 }),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
}, (t) => [
  uniqueIndex('inventory_items_sku_uq').on(t.clubId, t.sku),
  index('inventory_items_club_kind_idx').on(t.clubId, t.kind),
  check('inventory_items_qty_chk', sql`${t.qtyAvailable} >= 0 and ${t.qtyOnLoan} >= 0`),
  check('inventory_items_min_chk', sql`${t.minStock} >= 0`),
]);

export const inventoryLots = pgTable('inventory_lots', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  itemId: uuid('item_id').notNull().references(() => inventoryItems.id, { onDelete: 'restrict' }),
  quantity: smallint('quantity').notNull(),
  unitCost: numeric('unit_cost', { precision: 14, scale: 2 }),
  supplier: varchar('supplier', { length: 160 }),
  documentRef: varchar('document_ref', { length: 80 }),
  receivedOn: date('received_on').notNull(),
  financeTransactionId: uuid('finance_transaction_id'),
  createdAt: tstz('created_at').notNull().defaultNow(),
}, (t) => [index('inventory_lots_item_idx').on(t.itemId), check('inventory_lots_qty_chk', sql`${t.quantity} > 0`)]);

export const inventoryLoans = pgTable('inventory_loans', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  itemId: uuid('item_id').notNull().references(() => inventoryItems.id, { onDelete: 'restrict' }),
  quantity: smallint('quantity').notNull(),
  quantityReturned: smallint('quantity_returned').notNull().default(0),
  quantityLost: smallint('quantity_lost').notNull().default(0),
  recipientType: recipientTypeEnum('recipient_type').notNull(),
  recipientId: uuid('recipient_id'),
  divisionId: uuid('division_id').references(() => divisions.id, { onDelete: 'set null' }),
  dueOn: date('due_on'),
  status: loanStatusEnum('status').notNull().default('open'),
  ...timestamps,
}, (t) => [index('inventory_loans_item_idx').on(t.itemId), check('inventory_loans_qty_chk', sql`${t.quantity} > 0 and ${t.quantityReturned} >= 0 and ${t.quantityLost} >= 0 and ${t.quantityReturned} + ${t.quantityLost} <= ${t.quantity}`)]);

export const inventoryMaintenances = pgTable('inventory_maintenances', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  itemId: uuid('item_id').notNull().references(() => inventoryItems.id, { onDelete: 'restrict' }),
  quantity: smallint('quantity').notNull(),
  note: text('note'),
  startedOn: date('started_on').notNull(),
  returnOn: date('return_on').notNull(),
  returnedAt: tstz('returned_at'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [
  index('inventory_maint_item_idx').on(t.itemId),
  check('inventory_maint_qty_chk', sql`${t.quantity} > 0`),
]);

export const inventoryMovements = pgTable('inventory_movements', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  itemId: uuid('item_id').notNull().references(() => inventoryItems.id, { onDelete: 'restrict' }),
  type: inventoryMovementTypeEnum('type').notNull(),
  quantity: smallint('quantity').notNull(),
  recipientType: recipientTypeEnum('recipient_type'),
  recipientId: uuid('recipient_id'),
  divisionId: uuid('division_id').references(() => divisions.id, { onDelete: 'set null' }),
  loanId: uuid('loan_id').references(() => inventoryLoans.id, { onDelete: 'set null' }),
  maintenanceId: uuid('maintenance_id').references(() => inventoryMaintenances.id, { onDelete: 'set null' }),
  reason: text('reason'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: tstz('created_at').notNull().defaultNow(),
}, (t) => [index('inventory_movements_item_idx').on(t.itemId, t.createdAt), index('inventory_movements_loan_idx').on(t.loanId)]);
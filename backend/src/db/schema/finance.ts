import { sql } from 'drizzle-orm';
import { boolean, char, check, date, index, numeric, pgTable, smallint, text, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { money, period, pk, timestamps, tstz } from './_shared.js';
import { chargeStatusEnum, contractStatusEnum, financeDirectionEnum, financeExceptionTypeEnum, financeSourceTypeEnum, installmentStatusEnum, payeeTypeEnum, paymentMethodEnum, recurrenceEnum, sponsorshipStatusEnum, transferDirectionEnum } from './enums.js';
import { tenants } from './tenancy.js';
import { users } from './platform.js';
import { clubs, divisions } from './clubs.js';
import { athletes, staffMembers } from './people.js';
import { seasons } from './competitions.js';
import { files } from './files.js';

export const financeCategories = pgTable('finance_categories', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  direction: financeDirectionEnum('direction').notNull(),
  code: varchar('code', { length: 40 }).notNull(),
  name: varchar('name', { length: 80 }).notNull(),
  isSystem: boolean('is_system').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
}, (t) => [uniqueIndex('finance_categories_uq').on(t.tenantId, t.direction, t.code)]);

export const financeTransactions = pgTable('finance_transactions', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  divisionId: uuid('division_id').references(() => divisions.id, { onDelete: 'set null' }),
  seasonId: uuid('season_id').references(() => seasons.id, { onDelete: 'set null' }),
  direction: financeDirectionEnum('direction').notNull(),
  categoryId: uuid('category_id').notNull().references(() => financeCategories.id, { onDelete: 'restrict' }),
  amount: money('amount').notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  occurredOn: date('occurred_on').notNull(),
  description: varchar('description', { length: 255 }).notNull(),
  counterparty: varchar('counterparty', { length: 160 }),
  sourceType: financeSourceTypeEnum('source_type').notNull().default('manual'),
  sourceId: uuid('source_id'),
  attachmentFileId: uuid('attachment_file_id').references(() => files.id, { onDelete: 'set null' }),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  voidedAt: tstz('voided_at'),
  voidedBy: uuid('voided_by').references(() => users.id, { onDelete: 'set null' }),
  voidReason: text('void_reason'),
  ...timestamps,
}, (t) => [
  uniqueIndex('finance_tx_source_uq').on(t.sourceType, t.sourceId).where(sql`${t.sourceId} is not null and ${t.voidedAt} is null`),
  index('finance_tx_club_date_idx').on(t.clubId, t.occurredOn),
  index('finance_tx_category_idx').on(t.categoryId),
  check('finance_tx_amount_chk', sql`${t.amount} > 0`),
  check('finance_tx_void_chk', sql`${t.voidedAt} is null or ${t.voidReason} is not null`),
]);

export const feePlans = pgTable('fee_plans', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  divisionId: uuid('division_id').notNull().references(() => divisions.id, { onDelete: 'restrict' }),
  name: varchar('name', { length: 80 }).notNull(),
  amount: money('amount').notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  dueDay: smallint('due_day').notNull(),
  validFrom: date('valid_from').notNull(),
  validTo: date('valid_to'),
  isActive: boolean('is_active').notNull().default(true),
  ...timestamps,
}, (t) => [
  index('fee_plans_division_idx').on(t.divisionId),
  check('fee_plans_amount_chk', sql`${t.amount} >= 0`),
  check('fee_plans_due_day_chk', sql`${t.dueDay} between 1 and 28`),
  check('fee_plans_dates_chk', sql`${t.validTo} is null or ${t.validTo} >= ${t.validFrom}`),
]);

export const salaryContracts = pgTable('salary_contracts', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  payeeType: payeeTypeEnum('payee_type').notNull(),
  athleteId: uuid('athlete_id').references(() => athletes.id, { onDelete: 'restrict' }),
  staffMemberId: uuid('staff_member_id').references(() => staffMembers.id, { onDelete: 'restrict' }),
  divisionId: uuid('division_id').references(() => divisions.id, { onDelete: 'set null' }),
  amount: money('amount').notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  payDay: smallint('pay_day').notNull(),
  validFrom: date('valid_from').notNull(),
  validTo: date('valid_to'),
  status: contractStatusEnum('status').notNull().default('active'),
  notes: text('notes'),
  ...timestamps,
}, (t) => [
  index('salary_contracts_club_idx').on(t.clubId, t.status),
  check('salary_contracts_payee_chk', sql`(${t.payeeType} = 'athlete' and ${t.athleteId} is not null and ${t.staffMemberId} is null) or (${t.payeeType} = 'staff' and ${t.staffMemberId} is not null and ${t.athleteId} is null)`),
  check('salary_contracts_amount_chk', sql`${t.amount} > 0 and ${t.payDay} between 1 and 28`),
  check('salary_contracts_dates_chk', sql`${t.validTo} is null or ${t.validTo} >= ${t.validFrom}`),
]);

export const athleteFinanceExceptions = pgTable('athlete_finance_exceptions', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  type: financeExceptionTypeEnum('type').notNull(),
  scholarshipPercent: numeric('scholarship_percent', { precision: 5, scale: 2 }),
  exemptFee: boolean('exempt_fee').notNull().default(false),
  salaryContractId: uuid('salary_contract_id').references(() => salaryContracts.id, { onDelete: 'restrict' }),
  reason: text('reason').notNull(),
  validFrom: date('valid_from').notNull(),
  validTo: date('valid_to'),
  approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [
  index('afe_athlete_idx').on(t.athleteId),
  check('afe_percent_chk', sql`${t.scholarshipPercent} is null or (${t.scholarshipPercent} > 0 and ${t.scholarshipPercent} <= 100)`),
  check('afe_type_chk', sql`
    (${t.type} = 'scholarship' and ${t.scholarshipPercent} is not null and ${t.salaryContractId} is null and not ${t.exemptFee})
    or (${t.type} = 'salary' and ${t.salaryContractId} is not null and ${t.scholarshipPercent} is null)
    or (${t.type} = 'mixed' and ${t.salaryContractId} is not null and not ${t.exemptFee})`),
  check('afe_dates_chk', sql`${t.validTo} is null or ${t.validTo} >= ${t.validFrom}`),
]);

export const feeCharges = pgTable('fee_charges', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  divisionId: uuid('division_id').notNull().references(() => divisions.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  feePlanId: uuid('fee_plan_id').notNull().references(() => feePlans.id, { onDelete: 'restrict' }),
  exceptionId: uuid('exception_id').references(() => athleteFinanceExceptions.id, { onDelete: 'set null' }),
  period: period('period').notNull(),
  baseAmount: money('base_amount').notNull(),
  discountAmount: money('discount_amount').notNull().default('0'),
  amountDue: money('amount_due').generatedAlwaysAs(sql`base_amount - discount_amount`),
  amountPaid: money('amount_paid').notNull().default('0'),
  dueDate: date('due_date').notNull(),
  status: chargeStatusEnum('status').notNull().default('pending'),
  waivedReason: text('waived_reason'),
  ...timestamps,
}, (t) => [
  uniqueIndex('fee_charges_club_athlete_period_uq').on(t.clubId, t.athleteId, t.period),
  index('fee_charges_club_period_status_idx').on(t.clubId, t.period, t.status),
  check('fee_charges_period_chk', sql`${t.period} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
  check('fee_charges_amounts_chk', sql`${t.baseAmount} >= 0 and ${t.discountAmount} >= 0 and ${t.discountAmount} <= ${t.baseAmount} and ${t.amountPaid} >= 0 and ${t.amountPaid} <= ${t.baseAmount} - ${t.discountAmount}`),
]);

export const feePayments = pgTable('fee_payments', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  chargeId: uuid('charge_id').notNull().references(() => feeCharges.id, { onDelete: 'restrict' }),
  amount: money('amount').notNull(),
  method: paymentMethodEnum('method').notNull(),
  paidAt: tstz('paid_at').notNull(),
  reference: varchar('reference', { length: 80 }),
  receiptNumber: varchar('receipt_number', { length: 30 }),
  receivedBy: uuid('received_by').references(() => users.id, { onDelete: 'set null' }),
  attachmentFileId: uuid('attachment_file_id').references(() => files.id, { onDelete: 'set null' }),
  voidedAt: tstz('voided_at'),
  voidReason: text('void_reason'),
  createdAt: tstz('created_at').notNull().defaultNow(),
}, (t) => [
  index('fee_payments_charge_idx').on(t.chargeId),
  uniqueIndex('fee_payments_receipt_uq').on(t.tenantId, t.receiptNumber).where(sql`${t.receiptNumber} is not null`),
  check('fee_payments_amount_chk', sql`${t.amount} > 0`),
]);

export const salaryPayables = pgTable('salary_payables', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  contractId: uuid('contract_id').notNull().references(() => salaryContracts.id, { onDelete: 'restrict' }),
  period: period('period').notNull(),
  amountDue: money('amount_due').notNull(),
  amountPaid: money('amount_paid').notNull().default('0'),
  dueDate: date('due_date').notNull(),
  status: chargeStatusEnum('status').notNull().default('pending'),
  ...timestamps,
}, (t) => [
  uniqueIndex('salary_payables_contract_period_uq').on(t.contractId, t.period),
  check('salary_payables_amounts_chk', sql`${t.amountDue} >= 0 and ${t.amountPaid} >= 0 and ${t.amountPaid} <= ${t.amountDue}`),
]);

export const salaryPayments = pgTable('salary_payments', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  payableId: uuid('payable_id').notNull().references(() => salaryPayables.id, { onDelete: 'restrict' }),
  amount: money('amount').notNull(),
  method: paymentMethodEnum('method').notNull(),
  paidAt: tstz('paid_at').notNull(),
  reference: varchar('reference', { length: 80 }),
  paidBy: uuid('paid_by').references(() => users.id, { onDelete: 'set null' }),
  attachmentFileId: uuid('attachment_file_id').references(() => files.id, { onDelete: 'set null' }),
  voidedAt: tstz('voided_at'),
  voidReason: text('void_reason'),
  createdAt: tstz('created_at').notNull().defaultNow(),
}, (t) => [index('salary_payments_payable_idx').on(t.payableId), check('salary_payments_amount_chk', sql`${t.amount} > 0`)]);

export const sponsorships = pgTable('sponsorships', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  sponsorName: varchar('sponsor_name', { length: 160 }).notNull(),
  description: text('description'),
  amount: money('amount').notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  recurrence: recurrenceEnum('recurrence').notNull(),
  startsOn: date('starts_on').notNull(),
  endsOn: date('ends_on'),
  status: sponsorshipStatusEnum('status').notNull().default('active'),
  contractFileId: uuid('contract_file_id').references(() => files.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [
  index('sponsorships_club_idx').on(t.clubId, t.status),
  check('sponsorships_amount_chk', sql`${t.amount} > 0`),
  check('sponsorships_dates_chk', sql`${t.endsOn} is null or ${t.endsOn} >= ${t.startsOn}`),
]);

export const sponsorshipInstallments = pgTable('sponsorship_installments', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  sponsorshipId: uuid('sponsorship_id').notNull().references(() => sponsorships.id, { onDelete: 'cascade' }),
  dueOn: date('due_on').notNull(),
  amount: money('amount').notNull(),
  status: installmentStatusEnum('status').notNull().default('pending'),
  receivedAt: tstz('received_at'),
  ...timestamps,
}, (t) => [uniqueIndex('sponsorship_installments_uq').on(t.sponsorshipId, t.dueOn)]);

export const playerTransfers = pgTable('player_transfers', {
  id: pk(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'restrict' }),
  clubId: uuid('club_id').notNull().references(() => clubs.id, { onDelete: 'restrict' }),
  athleteId: uuid('athlete_id').notNull().references(() => athletes.id, { onDelete: 'restrict' }),
  direction: transferDirectionEnum('direction').notNull(),
  counterpartyClub: varchar('counterparty_club', { length: 160 }).notNull(),
  amount: money('amount').notNull(),
  currency: char('currency', { length: 3 }).notNull(),
  transferDate: date('transfer_date').notNull(),
  contractRef: varchar('contract_ref', { length: 80 }),
  notes: text('notes'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  ...timestamps,
}, (t) => [index('player_transfers_club_date_idx').on(t.clubId, t.transferDate), check('player_transfers_amount_chk', sql`${t.amount} >= 0`)]);
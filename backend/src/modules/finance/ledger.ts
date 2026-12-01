import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { financeCategories, financeTransactions } from '../../db/schema/index.js';
import { AppError } from '../../lib/errors.js';

export type LedgerInput = {
  tenantId: string; clubId: string; divisionId?: string | null; seasonId?: string | null;
  direction: 'income' | 'expense'; categoryCode: string; amount: string | number;
  currency: string; occurredOn: string; description: string; counterparty?: string | null;
  sourceType?: 'manual' | 'fee_payment' | 'salary_payment' | 'inventory_lot' | 'sponsorship' | 'transfer';
  sourceId?: string | null; attachmentFileId?: string | null; createdBy?: string | null;
};

export async function record(input: LedgerInput, executor: any = db) {
  const [cat] = await executor.select().from(financeCategories).where(and(
    eq(financeCategories.tenantId, input.tenantId), eq(financeCategories.direction, input.direction), eq(financeCategories.code, input.categoryCode),
  ));
  if (!cat) throw new AppError('CATEGORY_NOT_FOUND', 422, `Category ${input.direction}:${input.categoryCode} not found`);
  const amount = typeof input.amount === 'number' ? input.amount.toFixed(2) : input.amount;
  if (Number(amount) <= 0) throw new AppError('VALIDATION_ERROR', 422, 'Amount must be > 0');
  const [tx] = await executor.insert(financeTransactions).values({
    tenantId: input.tenantId, clubId: input.clubId, divisionId: input.divisionId ?? null, seasonId: input.seasonId ?? null,
    direction: input.direction, categoryId: cat.id, amount, currency: input.currency, occurredOn: input.occurredOn,
    description: input.description, counterparty: input.counterparty ?? null, sourceType: input.sourceType ?? 'manual',
    sourceId: input.sourceId ?? null, attachmentFileId: input.attachmentFileId ?? null, createdBy: input.createdBy ?? null,
  }).returning();
  return tx;
}

export async function voidSource(sourceType: string, sourceId: string, reason: string, userId?: string | null, executor: any = db) {
  const rows = await executor.select().from(financeTransactions).where(and(
    eq(financeTransactions.sourceType, sourceType as any), eq(financeTransactions.sourceId, sourceId), isNull(financeTransactions.voidedAt),
  ));
  for (const r of rows) {
    await executor.update(financeTransactions).set({ voidedAt: new Date(), voidedBy: userId ?? null, voidReason: reason }).where(eq(financeTransactions.id, r.id));
  }
  return rows.length;
}
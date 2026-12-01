import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { financeTransactions } from '../../db/schema/index.js';
import { registerReportProvider } from '../reports/registry.js';
import { toCents, fromCents } from '../../lib/money.js';

export function registerFinanceReport() {
  registerReportProvider({ module: 'finance', tabKey: 'finance', label: 'Finanzas', permission: 'finance.read', basePath: '/finance' });
}

export async function financeReport(ctx: { clubId: string }, q: { from?: string; to?: string }) {
  const rows = await db.select().from(financeTransactions).where(and(eq(financeTransactions.clubId, ctx.clubId), isNull(financeTransactions.voidedAt)));
  let income = 0; let expense = 0;
  const out: any[] = [];
  for (const r of rows) {
    const c = toCents(r.amount);
    if (r.direction === 'income') income += c; else expense += c;
    out.push([r.occurredOn, r.direction, r.description, r.amount, r.currency]);
  }
  return {
    headers: ['Fecha', 'Dirección', 'Descripción', 'Monto', 'Moneda'],
    rows: out,
    summary: { income: fromCents(income), expense: fromCents(expense), net: fromCents(income - expense) },
  };
}
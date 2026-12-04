import { and, eq, gte, lte, isNull } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { financeTransactions, financeCategories } from '../../db/schema/index.js';
import { registerReportProvider } from '../reports/registry.js';
import { toCents, fromCents } from '../../lib/money.js';

export function registerFinanceReport() {
  registerReportProvider({ module: 'finance', tabKey: 'finance', label: 'Finanzas', permission: 'finance.read', basePath: '/finance' });
}

export async function financeReport(ctx: { clubId: string }, q: { from?: string; to?: string; groupBy?: string }) {
  const where = [eq(financeTransactions.clubId, ctx.clubId), isNull(financeTransactions.voidedAt)];
  if (q.from) where.push(gte(financeTransactions.occurredOn, q.from));
  if (q.to) where.push(lte(financeTransactions.occurredOn, q.to));
  const rows = await db.select({ t: financeTransactions, c: financeCategories }).from(financeTransactions)
    .innerJoin(financeCategories, eq(financeTransactions.categoryId, financeCategories.id)).where(and(...where));

  let income = 0; let expense = 0;
  const byCategory = new Map<string, { name: string; direction: string; amount: number }>();
  const out: any[] = [];
  for (const { t, c } of rows) {
    const cents = toCents(t.amount);
    if (t.direction === 'income') income += cents; else expense += cents;
    if (!byCategory.has(c.id)) byCategory.set(c.id, { name: c.name, direction: c.direction, amount: 0 });
    byCategory.get(c.id)!.amount += t.direction === 'income' ? cents : -cents;
    out.push([t.occurredOn, t.direction === 'income' ? 'Ingreso' : 'Egreso', c.name, t.description, t.amount, t.currency]);
  }

  if (q.groupBy === 'category') {
    const list = [...byCategory.values()].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
    return {
      headers: ['Categoría', 'Dirección', 'Neto'],
      rows: list.map((o) => [o.name, o.direction === 'income' ? 'Ingreso' : 'Egreso', fromCents(o.amount)]),
      summary: { income: fromCents(income), expense: fromCents(expense), net: fromCents(income - expense) },
    };
  }

  out.sort((a, b) => String(b[0]).localeCompare(String(a[0])));
  return {
    headers: ['Fecha', 'Dirección', 'Categoría', 'Descripción', 'Monto', 'Moneda'],
    rows: out,
    summary: { income: fromCents(income), expense: fromCents(expense), net: fromCents(income - expense) },
  };
}
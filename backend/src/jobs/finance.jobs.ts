import { and, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { salaryContracts, salaryPayables, sponsorships, sponsorshipInstallments } from '../db/schema/index.js';
import { withAdvisoryLock } from '../lib/locks.js';
import { generateFeeCharges } from '../modules/finance/finance.routes.js';

export async function generateSalaryPayables(period: string) {
  return withAdvisoryLock(`sclub:finance:salary:${period}`, async () => {
    const contracts = await db.select().from(salaryContracts).where(eq(salaryContracts.status, 'active'));
    let created = 0;
    for (const c of contracts) {
      const dueDate = `${period}-${String(c.payDay).padStart(2, '0')}`;
      if (c.validFrom > dueDate || (c.validTo && c.validTo < dueDate)) continue;
      const ins = await db.insert(salaryPayables).values({ tenantId: c.tenantId, contractId: c.id, period, amountDue: c.amount, dueDate }).onConflictDoNothing().returning({ id: salaryPayables.id });
      if (ins.length) created++;
    }
    return { created };
  });
}

export async function generateSponsorshipInstallments() {
  return withAdvisoryLock('sclub:finance:sponsorship', async () => {
    const active = await db.select().from(sponsorships).where(eq(sponsorships.status, 'active'));
    let created = 0;
    for (const s of active) {
      const months = s.recurrence === 'once' ? 1 : s.recurrence === 'monthly' ? 12 : s.recurrence === 'quarterly' ? 16 : 12;
      const start = new Date(s.startsOn);
      const limit = s.endsOn ? new Date(s.endsOn) : new Date(start.getFullYear() + 1, start.getMonth(), 1);
      for (let i = 0; i < months; i++) {
        const d = new Date(start.getFullYear(), start.getMonth() + i * (s.recurrence === 'quarterly' ? 3 : s.recurrence === 'yearly' ? 12 : 1), 1);
        if (d > limit) break;
        const dueOn = d.toISOString().slice(0, 10);
        const ins = await db.insert(sponsorshipInstallments).values({ tenantId: s.tenantId, sponsorshipId: s.id, dueOn, amount: s.amount }).onConflictDoNothing().returning({ id: sponsorshipInstallments.id });
        if (ins.length) created++;
      }
    }
    return { created };
  });
}
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { financeCategories, financeTransactions, feePlans, athleteFinanceExceptions, feeCharges, feePayments, salaryContracts, salaryPayables, salaryPayments, sponsorships, sponsorshipInstallments, playerTransfers, rosterEntries, divisions, clubs, tenants, athletes } from '../../db/schema/index.js';
import { authenticate } from '../../plugins/auth.js';
import { clubContext, requireModule, requirePermission } from '../../plugins/tenant-context.js';
import { AppError } from '../../lib/errors.js';
import { audit } from '../../lib/audit.js';
import { applyScholarship, toCents, fromCents } from '../../lib/money.js';
import { record as ledgerRecord, voidSource } from './ledger.js';
import { env } from '../../config/env.js';

function dueDate(period: string, dueDay: number): string { return `${period}-${String(dueDay).padStart(2, '0')}`; }
function validPeriod(p: string): boolean { return /^\d{4}-(0[1-9]|1[0-2])$/.test(p); }

export async function generateFeeCharges(clubId: string, period: string, divisionIds: string[] | undefined, userId: string, ip?: string | null) {
  if (!validPeriod(period)) throw new AppError('PERIOD_INVALID', 422, 'Invalid period');
  return db.transaction(async (tx) => {
    const where = [eq(rosterEntries.clubId, clubId), eq(rosterEntries.isBillingPrimary, true), isNull(rosterEntries.leftOn)];
    if (divisionIds?.length) where.push(sql`${rosterEntries.divisionId} = any(${divisionIds})`);
    const entries = await tx.select().from(rosterEntries).where(and(...where));
    const divCache = new Map<string, any>();
    const autoPlanCache = new Map<string, string>();
    const club = (await tx.query.clubs.findFirst({ where: eq(clubs.id, clubId) }))!;
    const currency = (await tx.query.tenants.findFirst({ where: eq(tenants.id, club.tenantId) }))!.currency;
    let created = 0; let waived = 0; let skippedExisting = 0; const withoutPlan: string[] = [];
    for (const e of entries) {
      const dd = dueDate(period, 1);
      const plans = await tx.select().from(feePlans).where(and(eq(feePlans.divisionId, e.divisionId), eq(feePlans.isActive, true)));
      let plan = plans.find((p) => p.validFrom <= dd && (!p.validTo || p.validTo >= dd));
      let dueDay = plan?.dueDay ?? 1;
      let base: string = plan?.amount ?? '0';
      let planId = plan?.id;
      if (!plan) {
        let div = divCache.get(e.divisionId);
        if (!div) { [div] = await tx.select().from(divisions).where(eq(divisions.id, e.divisionId)); divCache.set(e.divisionId, div); }
        if (!div?.isPaid || div.monthlyFee == null || Number(div.monthlyFee) <= 0) { withoutPlan.push(e.athleteId); continue; }
        base = div.monthlyFee;
        if (!autoPlanCache.has(e.divisionId)) {
          const [np] = await tx.insert(feePlans).values({ tenantId: club.tenantId, clubId, divisionId: e.divisionId, name: 'Mensualidad', amount: div.monthlyFee, currency, dueDay, validFrom: dd }).returning({ id: feePlans.id });
          autoPlanCache.set(e.divisionId, np.id);
        }
        planId = autoPlanCache.get(e.divisionId);
      }
      const due = dueDate(period, dueDay);
      const [exc] = await tx.select().from(athleteFinanceExceptions).where(and(eq(athleteFinanceExceptions.athleteId, e.athleteId), eq(athleteFinanceExceptions.clubId, clubId)));
      let discount = '0'; let status: 'pending' | 'waived' = 'pending'; let waivedReason: string | null = null; let exceptionId: string | null = null;
      if (exc && exc.validFrom <= due && (!exc.validTo || exc.validTo >= due)) {
        exceptionId = exc.id;
        if (exc.type === 'scholarship') {
          const r = applyScholarship(base, Number(exc.scholarshipPercent));
          discount = r.discount;
          if (toCents(r.due) === 0) { status = 'waived'; waivedReason = 'Beca 100%'; }
        } else if (exc.type === 'salary') {
          if (exc.exemptFee) { discount = base; status = 'waived'; waivedReason = 'Exento por sueldo'; }
        } else if (exc.type === 'mixed') {
          if (exc.scholarshipPercent) {
            const r = applyScholarship(base, Number(exc.scholarshipPercent));
            discount = r.discount;
            if (toCents(r.due) === 0) { status = 'waived'; waivedReason = 'Mixto beca 100%'; }
          }
        }
      }
      const ins = await tx.insert(feeCharges).values({
        tenantId: club.tenantId,
        clubId, divisionId: e.divisionId, athleteId: e.athleteId, feePlanId: planId!, exceptionId,
        period, baseAmount: base!, discountAmount: discount, dueDate: due, status, waivedReason,
      }).onConflictDoNothing().returning({ id: feeCharges.id });
      if (ins.length) { created++; if (status === 'waived') waived++; } else skippedExisting++;
    }
    await audit({ tenantId: null, clubId, actorType: 'user', actorUserId: userId, action: 'finance.fee.generate', entityType: 'fee_charge', entityId: null, after: { period, created, waived, skippedExisting, withoutPlan }, ip: ip ?? null });
    return { created, waived, skippedExisting, withoutPlan };
  });
}

export const financeRoutes: FastifyPluginAsync = async (app) => {
  app.get('/:clubId/finance/categories', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.read')] }, async (req) => {
    return db.select().from(financeCategories).where(eq(financeCategories.tenantId, req.ctx!.tenantId));
  });

  app.get('/:clubId/finance/fee-plans', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.read')] }, async (req) => {
    return db.select().from(feePlans).where(eq(feePlans.clubId, req.ctx!.clubId));
  });
  app.post('/:clubId/finance/fee-plans', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const body = z.object({ divisionId: z.string().uuid(), name: z.string().min(1), amount: z.string(), dueDay: z.number().int().min(1).max(28), validFrom: z.string(), validTo: z.string().optional() }).parse(req.body);
    const [div] = await db.select().from(divisions).where(and(eq(divisions.id, body.divisionId), eq(divisions.clubId, ctx.clubId)));
    if (!div) throw new AppError('DIVISION_NOT_IN_CLUB', 422, 'Division not in club');
    const [p] = await db.insert(feePlans).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, ...body, validTo: body.validTo ?? null, currency: (await db.query.tenants.findFirst({ where: eq(tenants.id, ctx.tenantId) }))!.currency }).returning();
    return reply.status(201).send(p);
  });

  app.get('/:clubId/finance/exceptions', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.read')] }, async (req) => {
    return db.select().from(athleteFinanceExceptions).where(eq(athleteFinanceExceptions.clubId, req.ctx!.clubId));
  });
  app.post('/:clubId/finance/exceptions', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const body = z.object({ athleteId: z.string().uuid(), type: z.enum(['scholarship', 'salary', 'mixed']), scholarshipPercent: z.string().optional(), exemptFee: z.boolean().optional(), salaryContractId: z.string().uuid().optional(), reason: z.string().min(1), validFrom: z.string(), validTo: z.string().optional() }).parse(req.body);
    if (body.type === 'scholarship' && !body.scholarshipPercent) throw new AppError('INVALID_EXCEPTION_COMBINATION', 422, 'scholarshipPercent required');
    if ((body.type === 'salary' || body.type === 'mixed') && !body.salaryContractId) throw new AppError('INVALID_EXCEPTION_COMBINATION', 422, 'salaryContractId required');
    const [e] = await db.insert(athleteFinanceExceptions).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, ...body, scholarshipPercent: body.scholarshipPercent ?? null, exemptFee: body.exemptFee ?? false, salaryContractId: body.salaryContractId ?? null, validTo: body.validTo ?? null, approvedBy: req.authUser!.id }).returning();
    const charges = await db.select().from(feeCharges).where(and(eq(feeCharges.athleteId, body.athleteId), eq(feeCharges.clubId, ctx.clubId)));
    let recalculatedCharges = 0; let skippedChargesWithPayments = 0;
    for (const c of charges) {
      if (c.dueDate < body.validFrom || (body.validTo && c.dueDate > body.validTo)) continue;
      if (c.status !== 'pending' || toCents(c.amountPaid) > 0) { skippedChargesWithPayments++; continue; }
      let discount = '0'; let status: 'pending' | 'waived' = 'pending'; let reason: string | null = null;
      if (body.type === 'scholarship' && body.scholarshipPercent) {
        const r = applyScholarship(c.baseAmount, Number(body.scholarshipPercent));
        discount = r.discount; if (toCents(r.due) === 0) { status = 'waived'; reason = 'Beca 100%'; }
      } else if (body.type === 'salary' && body.exemptFee) { discount = c.baseAmount; status = 'waived'; reason = 'Exento por sueldo'; }
      else if (body.type === 'mixed' && body.scholarshipPercent) {
        const r = applyScholarship(c.baseAmount, Number(body.scholarshipPercent));
        discount = r.discount; if (toCents(r.due) === 0) { status = 'waived'; reason = 'Mixto beca 100%'; }
      }
      await db.update(feeCharges).set({ discountAmount: discount, status, waivedReason: reason, exceptionId: e.id, updatedAt: new Date() }).where(eq(feeCharges.id, c.id));
      recalculatedCharges++;
    }
    return reply.status(201).send({ exception: e, recalculatedCharges, skippedChargesWithPayments });
  });

  app.post('/:clubId/finance/fee-charges/generate', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.write')] }, async (req) => {
    const ctx = req.ctx!;
    const body = z.object({ period: z.string(), divisionIds: z.array(z.string().uuid()).optional() }).parse(req.body);
    return generateFeeCharges(ctx.clubId, body.period, body.divisionIds, req.authUser!.id, req.ip);
  });

  app.get('/:clubId/finance/fee-charges', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.read')] }, async (req) => {
    const ctx = req.ctx!;
    const q = z.object({ period: z.string().optional(), status: z.string().optional(), divisionId: z.string().uuid().optional() }).parse(req.query);
    const where = [eq(feeCharges.clubId, ctx.clubId)];
    if (q.period) where.push(eq(feeCharges.period, q.period));
    if (q.status) where.push(eq(feeCharges.status, q.status as any));
    if (q.divisionId) where.push(eq(feeCharges.divisionId, q.divisionId));
    const rows = await db.select().from(feeCharges).where(and(...where));
    const athleteIds = [...new Set(rows.map((r) => r.athleteId))];
    const athleteRows = athleteIds.length ? await db.select({ id: athletes.id, firstName: athletes.firstName, lastName: athletes.lastName, documentNumber: athletes.documentNumber }).from(athletes).where(inArray(athletes.id, athleteIds)) : [];
    const athleteMap = new Map(athleteRows.map((a) => [a.id, `${a.firstName} ${a.lastName}`]));
    const divs = await db.select({ id: divisions.id, name: divisions.name }).from(divisions).where(eq(divisions.clubId, ctx.clubId));
    const divMap = new Map(divs.map((d) => [d.id, d.name]));
    const summary = { pending: 0, paid: 0, waived: 0, partial: 0 };
    for (const r of rows) (summary as any)[r.status] = ((summary as any)[r.status] ?? 0) + 1;
    return { data: rows.map((r) => ({ ...r, athleteName: athleteMap.get(r.athleteId) ?? null, divisionName: divMap.get(r.divisionId) ?? null })), summary };
  });

  app.post('/:clubId/finance/fee-charges/:id/payments', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ amount: z.string(), method: z.enum(['cash', 'bank_transfer', 'qr', 'card', 'check', 'other']), paidAt: z.string(), reference: z.string().optional(), receiptNumber: z.string().optional(), attachmentFileId: z.string().uuid().optional() }).parse(req.body);
    const result = await db.transaction(async (tx) => {
      const [charge] = await tx.select().from(feeCharges).where(and(eq(feeCharges.id, id), eq(feeCharges.clubId, ctx.clubId))).for('update');
      if (!charge) throw new AppError('NOT_FOUND', 404, 'Charge not found');
      if (charge.status === 'waived' || charge.status === 'cancelled') throw new AppError('CHARGE_NOT_PAYABLE', 409, 'Charge not payable');
      const pendingCents = toCents(charge.amountDue ?? 0) - toCents(charge.amountPaid ?? 0);
      const payCents = toCents(body.amount);
      if (payCents <= 0) throw new AppError('VALIDATION_ERROR', 422, 'Amount must be > 0');
      if (payCents > pendingCents) throw new AppError('OVERPAYMENT', 409, 'Overpayment', { pending: fromCents(pendingCents) });
      const [payment] = await tx.insert(feePayments).values({ tenantId: ctx.tenantId, chargeId: id, amount: body.amount, method: body.method, paidAt: new Date(body.paidAt), reference: body.reference ?? null, receiptNumber: body.receiptNumber ?? null, receivedBy: req.authUser!.id, attachmentFileId: body.attachmentFileId ?? null }).returning();
      const newPaid = fromCents(toCents(charge.amountPaid ?? 0) + payCents);
      const status = toCents(newPaid) >= toCents(charge.amountDue ?? 0) ? 'paid' : 'partial';
      const [updated] = await tx.update(feeCharges).set({ amountPaid: newPaid, status, updatedAt: new Date() }).where(eq(feeCharges.id, id)).returning();
      await ledgerRecord({ tenantId: ctx.tenantId, clubId: ctx.clubId, divisionId: charge.divisionId, direction: 'income', categoryCode: 'fees', amount: body.amount, currency: (await tx.query.tenants.findFirst({ where: eq(tenants.id, ctx.tenantId) }))!.currency, occurredOn: body.paidAt.slice(0, 10), description: `Pago cuota ${charge.period}`, sourceType: 'fee_payment', sourceId: payment.id, createdBy: req.authUser!.id }, tx);
      return { payment, charge: updated };
    });
    return reply.status(201).send(result);
  });

  // Dues summary per division for a period
  app.get('/:clubId/finance/dues/summary', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.read')] }, async (req) => {
    const ctx = req.ctx!;
    const q = z.object({ period: z.string() }).parse(req.query);
    const divs = await db.select().from(divisions).where(and(eq(divisions.clubId, ctx.clubId), eq(divisions.isPaid, true)));
    const out: any[] = [];
    for (const d of divs) {
      const entries = await db.select().from(rosterEntries).where(and(eq(rosterEntries.clubId, ctx.clubId), eq(rosterEntries.divisionId, d.id), eq(rosterEntries.isBillingPrimary, true), isNull(rosterEntries.leftOn)));
      const charges = await db.select().from(feeCharges).where(and(eq(feeCharges.clubId, ctx.clubId), eq(feeCharges.divisionId, d.id), eq(feeCharges.period, q.period)));
      const total = entries.length;
      const paid = charges.filter((c) => c.status === 'paid').length;
      const waived = charges.filter((c) => c.status === 'waived').length;
      const withDebt = charges.filter((c) => c.status === 'pending' || c.status === 'partial').length;
      const expected = charges.reduce((s, c) => s + toCents(c.amountDue ?? 0), 0);
      const collected = charges.reduce((s, c) => s + toCents(c.amountPaid ?? 0), 0);
      out.push({ divisionId: d.id, divisionName: d.name, monthlyFee: d.monthlyFee, totalPlayers: total, paid, waived, withDebt, expected: fromCents(expected), collected: fromCents(collected) });
    }
    return out;
  });

  // Per-athlete dues list for a division, ordered by months owed desc
  app.get('/:clubId/finance/dues', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.read')] }, async (req) => {
    const ctx = req.ctx!;
    const q = z.object({ divisionId: z.string().uuid(), period: z.string().optional() }).parse(req.query);
    const entries = await db.select().from(rosterEntries).where(and(eq(rosterEntries.clubId, ctx.clubId), eq(rosterEntries.divisionId, q.divisionId), eq(rosterEntries.isBillingPrimary, true), isNull(rosterEntries.leftOn)));
    const athleteIds = entries.map((e) => e.athleteId);
    if (!athleteIds.length) return [];
    const charges = await db.select().from(feeCharges).where(and(eq(feeCharges.clubId, ctx.clubId), eq(feeCharges.divisionId, q.divisionId), inArray(feeCharges.athleteId, athleteIds)));
    const athleteRows = await db.select({ id: athletes.id, firstName: athletes.firstName, lastName: athletes.lastName, documentNumber: athletes.documentNumber }).from(athletes).where(inArray(athletes.id, athleteIds));
    const nameMap = new Map(athleteRows.map((a) => [a.id, `${a.firstName} ${a.lastName}`]));
    const docMap = new Map(athleteRows.map((a) => [a.id, a.documentNumber]));
    const byAthlete = new Map<string, any[]>();
    for (const c of charges) {
      if (q.period && c.period > q.period) continue;
      if (!byAthlete.has(c.athleteId)) byAthlete.set(c.athleteId, []);
      byAthlete.get(c.athleteId)!.push(c);
    }
    const out = athleteIds.map((aid) => {
      const list = (byAthlete.get(aid) ?? []).sort((a, b) => a.period.localeCompare(b.period));
      const owed = list.filter((c) => c.status === 'pending' || c.status === 'partial');
      const monthsOwed = owed.length;
      const amountOwed = owed.reduce((s, c) => s + (toCents(c.amountDue ?? 0) - toCents(c.amountPaid ?? 0)), 0);
      return { athleteId: aid, athleteName: nameMap.get(aid) ?? aid, documentNumber: docMap.get(aid) ?? null, monthsOwed, amountOwed: fromCents(amountOwed), charges: list.map((c) => ({ id: c.id, period: c.period, amountDue: c.amountDue, amountPaid: c.amountPaid, dueDate: c.dueDate, status: c.status })) };
    }).sort((a, b) => b.monthsOwed - a.monthsOwed || a.athleteName.localeCompare(b.athleteName));
    return out;
  });

  // Pay multiple months for one athlete (oldest first)
  app.post('/:clubId/finance/dues/:athleteId/pay', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const { athleteId } = z.object({ athleteId: z.string().uuid() }).parse(req.params);
    const body = z.object({ months: z.number().int().min(1), method: z.enum(['cash', 'bank_transfer', 'qr', 'card', 'check', 'other']), paidAt: z.string(), reference: z.string().optional(), attachmentFileId: z.string().uuid().optional() }).parse(req.body);
    const result = await db.transaction(async (tx) => {
      const owed = await tx.select().from(feeCharges).where(and(eq(feeCharges.clubId, ctx.clubId), eq(feeCharges.athleteId, athleteId), sql`${feeCharges.status} in ('pending','partial')`)).orderBy(feeCharges.period);
      const target = owed.slice(0, body.months);
      if (!target.length) throw new AppError('NO_DUES', 409, 'No pending dues');
      const currency = (await tx.query.tenants.findFirst({ where: eq(tenants.id, ctx.tenantId) }))!.currency;
      const payments: any[] = [];
      for (const c of target) {
        const due = toCents(c.amountDue ?? 0) - toCents(c.amountPaid ?? 0);
        if (due <= 0) continue;
        const amount = fromCents(due);
        const [payment] = await tx.insert(feePayments).values({ tenantId: ctx.tenantId, chargeId: c.id, amount, method: body.method, paidAt: new Date(body.paidAt), reference: body.reference ?? null, receivedBy: req.authUser!.id, attachmentFileId: body.attachmentFileId ?? null }).returning();
        await tx.update(feeCharges).set({ amountPaid: fromCents(toCents(c.amountPaid ?? 0) + due), status: 'paid', updatedAt: new Date() }).where(eq(feeCharges.id, c.id));
        await ledgerRecord({ tenantId: ctx.tenantId, clubId: ctx.clubId, divisionId: c.divisionId, direction: 'income', categoryCode: 'fees', amount, currency, occurredOn: body.paidAt.slice(0, 10), description: `Pago cuota ${c.period}`, sourceType: 'fee_payment', sourceId: payment.id, createdBy: req.authUser!.id }, tx);
        payments.push(payment);
      }
      return { paid: payments.length };
    });
    return reply.status(201).send(result);
  });

  app.get('/:clubId/finance/dashboard', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.read')] }, async (req) => {
    const ctx = req.ctx!;
    const rows = await db.select().from(financeTransactions).where(and(eq(financeTransactions.clubId, ctx.clubId), isNull(financeTransactions.voidedAt)));
    let income = 0; let expense = 0;
    const byCategory: Record<string, number> = {};
    for (const r of rows) {
      const cents = toCents(r.amount);
      if (r.direction === 'income') income += cents; else expense += cents;
      byCategory[r.categoryId] = (byCategory[r.categoryId] ?? 0) + (r.direction === 'income' ? cents : -cents);
    }
    const receivables = await db.select().from(feeCharges).where(and(eq(feeCharges.clubId, ctx.clubId), sql`${feeCharges.status} in ('pending','partial')`));
    const payables = await db.select().from(salaryPayables).where(and(eq(salaryPayables.tenantId, ctx.tenantId), sql`${salaryPayables.status} in ('pending','partial')`));
    const receivablesPending = receivables.reduce((s, c) => s + (toCents(c.amountDue ?? 0) - toCents(c.amountPaid ?? 0)), 0);
    const payablesPending = payables.reduce((s, p) => s + (toCents(p.amountDue) - toCents(p.amountPaid)), 0);
    return { income: fromCents(income), expense: fromCents(expense), net: fromCents(income - expense), byCategory, receivablesPending: fromCents(receivablesPending), payablesPending: fromCents(payablesPending), exceptions: { becado: 0, sueldo: 0, mixto: 0 } };
  });

  app.get('/:clubId/finance/transfers', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.read')] }, async (req) => {
    return db.select().from(playerTransfers).where(eq(playerTransfers.clubId, req.ctx!.clubId));
  });

  app.post('/:clubId/finance/transfers', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const body = z.object({ athleteId: z.string().uuid(), direction: z.enum(['in', 'out']), counterpartyClub: z.string().min(1), amount: z.string(), transferDate: z.string(), contractRef: z.string().optional(), notes: z.string().optional(), closeRosterEntries: z.boolean().optional() }).parse(req.body);
    const [t] = await db.insert(playerTransfers).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, ...body, amount: body.amount, currency: (await db.query.tenants.findFirst({ where: eq(tenants.id, ctx.tenantId) }))!.currency, contractRef: body.contractRef ?? null, notes: body.notes ?? null, createdBy: req.authUser!.id }).returning();
    if (body.closeRosterEntries && body.direction === 'out') await db.update(rosterEntries).set({ status: 'left', leftOn: body.transferDate, updatedAt: new Date() }).where(and(eq(rosterEntries.clubId, ctx.clubId), eq(rosterEntries.athleteId, body.athleteId), isNull(rosterEntries.leftOn)));
    return reply.status(201).send(t);
  });

  app.get('/:clubId/finance/sponsorships', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.read')] }, async (req) => {
    return db.select().from(sponsorships).where(eq(sponsorships.clubId, req.ctx!.clubId));
  });

  app.post('/:clubId/finance/sponsorships', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const body = z.object({ sponsorName: z.string().min(1), amount: z.string(), recurrence: z.enum(['once', 'monthly', 'quarterly', 'yearly']), startsOn: z.string(), endsOn: z.string().optional(), description: z.string().optional() }).parse(req.body);
    const [s] = await db.insert(sponsorships).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, sponsorName: body.sponsorName, amount: body.amount, currency: (await db.query.tenants.findFirst({ where: eq(tenants.id, ctx.tenantId) }))!.currency, recurrence: body.recurrence, startsOn: body.startsOn, endsOn: body.endsOn ?? null, description: body.description ?? null }).returning();
    const { generateSponsorshipInstallments } = await import('../../jobs/finance.jobs.js');
    const inst = await generateSponsorshipInstallments();
    return reply.status(201).send({ sponsorship: s, installments: inst });
  });

  app.post('/:clubId/finance/sponsorship-installments/:iid/receive', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.write')] }, async (req) => {
    const ctx = req.ctx!;
    const { iid } = z.object({ iid: z.string().uuid() }).parse(req.params);
    const [inst] = await db.select().from(sponsorshipInstallments).where(and(eq(sponsorshipInstallments.id, iid), eq(sponsorshipInstallments.tenantId, ctx.tenantId))).for('update');
    if (!inst) throw new AppError('NOT_FOUND', 404, 'Installment not found');
    if (inst.status === 'received') throw new AppError('INSTALLMENT_ALREADY_RECEIVED', 409, 'Already received');
    const [s] = await db.select().from(sponsorships).where(eq(sponsorships.id, inst.sponsorshipId));
    await db.update(sponsorshipInstallments).set({ status: 'received', receivedAt: new Date(), updatedAt: new Date() }).where(eq(sponsorshipInstallments.id, iid));
    await ledgerRecord({ tenantId: ctx.tenantId, clubId: s.clubId, direction: 'income', categoryCode: 'sponsorship', amount: inst.amount, currency: s.currency, occurredOn: new Date().toISOString().slice(0, 10), description: `Auspicio ${s.sponsorName}`, sourceType: 'sponsorship', sourceId: inst.id, createdBy: req.authUser!.id });
    return { ok: true };
  });

  app.get('/:clubId/finance/salary-contracts', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.read')] }, async (req) => {
    return db.select().from(salaryContracts).where(eq(salaryContracts.clubId, req.ctx!.clubId));
  });

  app.post('/:clubId/finance/salary-contracts', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const body = z.object({ payeeType: z.enum(['athlete', 'staff']), athleteId: z.string().uuid().optional(), staffMemberId: z.string().uuid().optional(), divisionId: z.string().uuid().optional(), amount: z.string(), payDay: z.number().int().min(1).max(28), validFrom: z.string(), validTo: z.string().optional(), notes: z.string().optional() }).parse(req.body);
    if (body.payeeType === 'athlete' && !body.athleteId) throw new AppError('VALIDATION_ERROR', 422, 'athleteId required');
    if (body.payeeType === 'staff' && !body.staffMemberId) throw new AppError('VALIDATION_ERROR', 422, 'staffMemberId required');
    const [c] = await db.insert(salaryContracts).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, payeeType: body.payeeType, athleteId: body.athleteId ?? null, staffMemberId: body.staffMemberId ?? null, divisionId: body.divisionId ?? null, amount: body.amount, currency: (await db.query.tenants.findFirst({ where: eq(tenants.id, ctx.tenantId) }))!.currency, payDay: body.payDay, validFrom: body.validFrom, validTo: body.validTo ?? null, notes: body.notes ?? null }).returning();
    return reply.status(201).send(c);
  });

  app.patch('/:clubId/finance/salary-contracts/:cid', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.write')] }, async (req) => {
    const ctx = req.ctx!;
    const { cid } = z.object({ cid: z.string().uuid() }).parse(req.params);
    const body = z.object({ amount: z.string().optional(), payDay: z.number().int().min(1).max(28).optional(), status: z.enum(['active', 'suspended', 'ended']).optional(), validTo: z.string().nullable().optional(), notes: z.string().nullable().optional() }).parse(req.body);
    const [u] = await db.update(salaryContracts).set({ ...body, updatedAt: new Date() }).where(and(eq(salaryContracts.id, cid), eq(salaryContracts.clubId, ctx.clubId))).returning();
    if (!u) throw new AppError('NOT_FOUND', 404, 'Contract not found');
    return u;
  });

  app.delete('/:clubId/finance/salary-contracts/:cid', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.write')] }, async (req) => {
    const ctx = req.ctx!;
    const { cid } = z.object({ cid: z.string().uuid() }).parse(req.params);
    const [u] = await db.update(salaryContracts).set({ status: 'ended', updatedAt: new Date() }).where(and(eq(salaryContracts.id, cid), eq(salaryContracts.clubId, ctx.clubId))).returning();
    if (!u) throw new AppError('NOT_FOUND', 404, 'Contract not found');
    return { ok: true };
  });

  // Salary roster for a division: all athletes + whether they have an active contract
  app.get('/:clubId/finance/salary-roster', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.read')] }, async (req) => {
    const ctx = req.ctx!;
    const q = z.object({ divisionId: z.string().uuid() }).parse(req.query);
    const entries = await db.select().from(rosterEntries).where(and(eq(rosterEntries.clubId, ctx.clubId), eq(rosterEntries.divisionId, q.divisionId), isNull(rosterEntries.leftOn)));
    const athleteIds = [...new Set(entries.map((e) => e.athleteId))];
    if (!athleteIds.length) return [];
    const athleteRows = await db.select({ id: athletes.id, firstName: athletes.firstName, lastName: athletes.lastName, documentNumber: athletes.documentNumber, avatarUrl: athletes.avatarUrl }).from(athletes).where(inArray(athletes.id, athleteIds));
    const contracts = await db.select().from(salaryContracts).where(and(eq(salaryContracts.clubId, ctx.clubId), eq(salaryContracts.status, 'active'), inArray(salaryContracts.athleteId, athleteIds)));
    const contractMap = new Map(contracts.map((c) => [c.athleteId, c]));
    return athleteRows.map((a) => {
      const c = contractMap.get(a.id);
      return { athleteId: a.id, athleteName: `${a.firstName} ${a.lastName}`, firstName: a.firstName, lastName: a.lastName, avatarUrl: a.avatarUrl, documentNumber: a.documentNumber, hasSalary: !!c, contractId: c?.id ?? null, amount: c?.amount ?? null, payDay: c?.payDay ?? null };
    });
  });

  app.get('/:clubId/finance/salary-payables', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.read')] }, async (req) => {
    const q = z.object({ contractId: z.string().uuid().optional() }).parse(req.query);
    const where = [eq(salaryPayables.tenantId, req.ctx!.tenantId)];
    if (q.contractId) where.push(eq(salaryPayables.contractId, q.contractId));
    return db.select().from(salaryPayables).where(and(...where));
  });

  app.post('/:clubId/finance/salary-contracts/:cid/pay', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const { cid } = z.object({ cid: z.string().uuid() }).parse(req.params);
    const body = z.object({ periods: z.array(z.string()).min(1), method: z.enum(['cash', 'bank_transfer', 'qr', 'card', 'check', 'other']), paidAt: z.string(), reference: z.string().optional(), attachmentFileId: z.string().uuid().optional() }).parse(req.body);
    const result = await db.transaction(async (tx) => {
      const [contract] = await tx.select().from(salaryContracts).where(and(eq(salaryContracts.id, cid), eq(salaryContracts.clubId, ctx.clubId)));
      if (!contract) throw new AppError('NOT_FOUND', 404, 'Contract not found');
      const currency = contract.currency;
      let paidCount = 0;
      for (const period of body.periods) {
        const dueDate = `${period}-${String(contract.payDay).padStart(2, '0')}`;
        let [payable] = await tx.select().from(salaryPayables).where(and(eq(salaryPayables.contractId, cid), eq(salaryPayables.period, period)));
        if (!payable) [payable] = await tx.insert(salaryPayables).values({ tenantId: ctx.tenantId, contractId: cid, period, amountDue: contract.amount, dueDate }).returning();
        if (payable.status === 'paid' || payable.status === 'waived' || payable.status === 'cancelled') continue;
        const due = toCents(payable.amountDue) - toCents(payable.amountPaid);
        if (due <= 0) continue;
        const amount = fromCents(due);
        const [payRow] = await tx.insert(salaryPayments).values({ tenantId: ctx.tenantId, payableId: payable.id, amount, method: body.method, paidAt: new Date(body.paidAt), reference: body.reference ?? null, paidBy: req.authUser!.id, attachmentFileId: body.attachmentFileId ?? null }).returning();
        await tx.update(salaryPayables).set({ amountPaid: fromCents(toCents(payable.amountPaid) + due), status: 'paid', updatedAt: new Date() }).where(eq(salaryPayables.id, payable.id));
        await ledgerRecord({ tenantId: ctx.tenantId, clubId: ctx.clubId, divisionId: contract.divisionId, direction: 'expense', categoryCode: 'salaries', amount, currency, occurredOn: body.paidAt.slice(0, 10), description: `Sueldo ${period}`, sourceType: 'salary_payment', sourceId: payRow.id, createdBy: req.authUser!.id }, tx);
        paidCount++;
      }
      return { paid: paidCount };
    });
    return reply.status(201).send(result);
  });

  app.post('/:clubId/finance/salary-payables/generate', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.write')] }, async (req) => {
    const body = z.object({ period: z.string() }).parse(req.body);
    const { generateSalaryPayables } = await import('../../jobs/finance.jobs.js');
    return generateSalaryPayables(body.period);
  });

  app.post('/:clubId/finance/salary-payables/:pid/payments', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const { pid } = z.object({ pid: z.string().uuid() }).parse(req.params);
    const body = z.object({ amount: z.string(), method: z.enum(['cash', 'bank_transfer', 'qr', 'card', 'check', 'other']), paidAt: z.string(), reference: z.string().optional(), attachmentFileId: z.string().uuid().optional() }).parse(req.body);
    const result = await db.transaction(async (tx) => {
      const [p] = await tx.select().from(salaryPayables).where(and(eq(salaryPayables.id, pid), eq(salaryPayables.tenantId, ctx.tenantId))).for('update');
      if (!p) throw new AppError('NOT_FOUND', 404, 'Payable not found');
      if (p.status === 'paid' || p.status === 'waived' || p.status === 'cancelled') throw new AppError('CHARGE_NOT_PAYABLE', 409, 'Not payable');
      const pending = toCents(p.amountDue) - toCents(p.amountPaid);
      const pay = toCents(body.amount);
      if (pay <= 0) throw new AppError('VALIDATION_ERROR', 422, 'Amount must be > 0');
      if (pay > pending) throw new AppError('OVERPAYMENT', 409, 'Overpayment', { pending: fromCents(pending) });
      const [payRow] = await tx.insert(salaryPayments).values({ tenantId: ctx.tenantId, payableId: pid, amount: body.amount, method: body.method, paidAt: new Date(body.paidAt), reference: body.reference ?? null, paidBy: req.authUser!.id, attachmentFileId: body.attachmentFileId ?? null }).returning();
      const newPaid = fromCents(toCents(p.amountPaid) + pay);
      const status = toCents(newPaid) >= toCents(p.amountDue) ? 'paid' : 'partial';
      const [u] = await tx.update(salaryPayables).set({ amountPaid: newPaid, status, updatedAt: new Date() }).where(eq(salaryPayables.id, pid)).returning();
      const [c] = await tx.select().from(salaryContracts).where(eq(salaryContracts.id, p.contractId));
      await ledgerRecord({ tenantId: ctx.tenantId, clubId: c.clubId, divisionId: c.divisionId, direction: 'expense', categoryCode: 'salaries', amount: body.amount, currency: c.currency, occurredOn: body.paidAt.slice(0, 10), description: `Sueldo ${p.period}`, sourceType: 'salary_payment', sourceId: payRow.id, createdBy: req.authUser!.id }, tx);
      return { payment: payRow, payable: u };
    });
    return reply.status(201).send(result);
  });

  app.get('/:clubId/finance/transactions', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.read')] }, async (req) => {
    return db.select().from(financeTransactions).where(and(eq(financeTransactions.clubId, req.ctx!.clubId), isNull(financeTransactions.voidedAt)));
  });

  app.post('/:clubId/finance/transactions', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const body = z.object({ direction: z.enum(['income', 'expense']), categoryCode: z.string(), amount: z.string(), occurredOn: z.string(), description: z.string().min(1), divisionId: z.string().uuid().optional(), seasonId: z.string().uuid().optional(), counterparty: z.string().optional(), attachmentFileId: z.string().uuid().optional() }).parse(req.body);
    const [cat] = await db.select().from(financeCategories).where(and(eq(financeCategories.tenantId, ctx.tenantId), eq(financeCategories.direction, body.direction), eq(financeCategories.code, body.categoryCode)));
    if (!cat) throw new AppError('CATEGORY_DIRECTION_MISMATCH', 422, 'Category/direction mismatch');
    const tx = await ledgerRecord({ tenantId: ctx.tenantId, clubId: ctx.clubId, direction: body.direction, categoryCode: body.categoryCode, amount: body.amount, currency: (await db.query.tenants.findFirst({ where: eq(tenants.id, ctx.tenantId) }))!.currency, occurredOn: body.occurredOn, description: body.description, divisionId: body.divisionId ?? null, seasonId: body.seasonId ?? null, counterparty: body.counterparty ?? null, attachmentFileId: body.attachmentFileId ?? null, createdBy: req.authUser!.id });
    return reply.status(201).send(tx);
  });

  app.post('/:clubId/finance/transactions/:tid/void', { preHandler: [authenticate, clubContext, requireModule('finance'), requirePermission('finance.write')] }, async (req) => {
    const ctx = req.ctx!;
    const { tid } = z.object({ tid: z.string().uuid() }).parse(req.params);
    const body = z.object({ reason: z.string().min(1) }).parse(req.body);
    const [t] = await db.select().from(financeTransactions).where(and(eq(financeTransactions.id, tid), eq(financeTransactions.clubId, ctx.clubId)));
    if (!t) throw new AppError('NOT_FOUND', 404, 'Transaction not found');
    if (t.sourceType !== 'manual') throw new AppError('AUTO_TRANSACTION_VOID_VIA_SOURCE', 409, 'Void via source');
    await db.update(financeTransactions).set({ voidedAt: new Date(), voidedBy: req.authUser!.id, voidReason: body.reason }).where(eq(financeTransactions.id, tid));
    return { ok: true };
  });
};
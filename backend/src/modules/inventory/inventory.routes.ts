import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { and, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { inventoryCategories, inventoryItems, inventoryLots, inventoryLoans, inventoryMaintenances, inventoryMovements, divisions, tenants, staffMembers, athletes } from '../../db/schema/index.js';
import { authenticate } from '../../plugins/auth.js';
import { clubContext, requirePermission } from '../../plugins/tenant-context.js';
import { AppError } from '../../lib/errors.js';
import { pageToOffset, paged, paginationQuerySchema } from '../../lib/pagination.js';

const catSchema = z.object({ name: z.string().min(1).max(80), kind: z.enum(['asset', 'training_material', 'apparel']) });
const itemSchema = z.object({
  categoryId: z.string().uuid(), sku: z.string().min(1).max(40), name: z.string().min(1).max(120),
  kind: z.enum(['asset', 'training_material', 'apparel']), unit: z.string().max(20).default('un'),
  size: z.string().max(20).optional(), color: z.string().max(40).optional(),
  apparelVariant: z.enum(['home', 'away', 'training', 'casual', 'other']).optional(),
  minStock: z.number().int().min(0).default(0), description: z.string().optional(),
  initialQuantity: z.number().int().min(0).default(0), unitCost: z.string().optional(),
});
const recipientSchema = z.object({ type: z.enum(['staff', 'athlete', 'other']), id: z.string().uuid().optional(), name: z.string().max(160).optional() });

function today(): string { return new Date().toISOString().slice(0, 10); }

async function lockItem(tx: any, clubId: string, itemId: string) {
  const [item] = await tx.select().from(inventoryItems).where(and(eq(inventoryItems.id, itemId), eq(inventoryItems.clubId, clubId))).for('update');
  if (!item) throw new AppError('NOT_FOUND', 404, 'Item not found');
  if (!item.isActive) throw new AppError('ITEM_INACTIVE', 409, 'Item is inactive');
  return item;
}

export const inventoryRoutes: FastifyPluginAsync = async (app) => {
  // Categories
  app.get('/:clubId/inventory/categories', { preHandler: [authenticate, clubContext, requirePermission('inventory.read')] }, async (req) => {
    return db.select().from(inventoryCategories).where(eq(inventoryCategories.clubId, req.ctx!.clubId));
  });
  app.post('/:clubId/inventory/categories', { preHandler: [authenticate, clubContext, requirePermission('inventory.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const body = catSchema.parse(req.body);
    const dup = await db.query.inventoryCategories.findFirst({ where: and(eq(inventoryCategories.clubId, ctx.clubId), eq(inventoryCategories.kind, body.kind), eq(inventoryCategories.name, body.name)) });
    if (dup) throw new AppError('CATEGORY_EXISTS', 409, 'Category already exists');
    const [c] = await db.insert(inventoryCategories).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, ...body }).returning();
    return reply.status(201).send(c);
  });

  // Items
  app.get('/:clubId/inventory/items', { preHandler: [authenticate, clubContext, requirePermission('inventory.read')] }, async (req) => {
    const ctx = req.ctx!;
    const q = paginationQuerySchema.extend({ kind: z.string().optional(), lowStock: z.string().optional(), search: z.string().optional() }).parse(req.query);
    const where = [eq(inventoryItems.clubId, ctx.clubId)];
    if (q.kind) where.push(eq(inventoryItems.kind, q.kind as any));
    if (q.search) where.push(sql`${inventoryItems.name} ilike ${'%' + q.search + '%'}`);
    const { limit, offset } = pageToOffset(q);
    const rows = await db.select().from(inventoryItems).where(and(...where)).limit(limit).offset(offset);
    const mapped = q.lowStock === 'true' ? rows.filter((i) => i.qtyAvailable <= i.minStock) : rows;
    return mapped.map((i) => ({ ...i, isLowStock: i.qtyAvailable <= i.minStock }));
  });
  app.post('/:clubId/inventory/items', { preHandler: [authenticate, clubContext, requirePermission('inventory.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const body = itemSchema.parse(req.body);
    const [cat] = await db.select().from(inventoryCategories).where(and(eq(inventoryCategories.id, body.categoryId), eq(inventoryCategories.clubId, ctx.clubId)));
    if (!cat) throw new AppError('CATEGORY_NOT_FOUND', 422, 'Category not found');
    if (cat.kind !== body.kind) throw new AppError('CATEGORY_KIND_MISMATCH', 422, 'Category kind mismatch');
    const dup = await db.query.inventoryItems.findFirst({ where: and(eq(inventoryItems.clubId, ctx.clubId), eq(inventoryItems.sku, body.sku)) });
    if (dup) throw new AppError('SKU_TAKEN', 409, 'SKU already exists');
    const result = await db.transaction(async (tx) => {
      const [item] = await tx.insert(inventoryItems).values({
        tenantId: ctx.tenantId, clubId: ctx.clubId, categoryId: body.categoryId, sku: body.sku, name: body.name,
        kind: body.kind, unit: body.unit, size: body.size ?? null, color: body.color ?? null,
        apparelVariant: body.apparelVariant ?? null, minStock: body.minStock, description: body.description ?? null,
        qtyAvailable: body.initialQuantity, unitCost: body.unitCost ?? null,
      }).returning();
      if (body.initialQuantity > 0) await tx.insert(inventoryMovements).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, itemId: item.id, type: 'initial', quantity: body.initialQuantity, createdBy: req.authUser!.id });
      return item;
    });
    return reply.status(201).send(result);
  });
  app.patch('/:clubId/inventory/items/:id', { preHandler: [authenticate, clubContext, requirePermission('inventory.write')] }, async (req) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = itemSchema.partial().parse(req.body);
    const [u] = await db.update(inventoryItems).set({ ...body, updatedAt: new Date() }).where(and(eq(inventoryItems.id, id), eq(inventoryItems.clubId, ctx.clubId))).returning();
    if (!u) throw new AppError('NOT_FOUND', 404, 'Item not found');
    return u;
  });

  // Lot in
  app.post('/:clubId/inventory/items/:id/lots', { preHandler: [authenticate, clubContext, requirePermission('inventory.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ quantity: z.number().int().positive(), unitCost: z.string().optional(), supplier: z.string().max(160).optional(), documentRef: z.string().max(80).optional(), receivedOn: z.string() }).parse(req.body);
    await db.transaction(async (tx) => {
      const item = await lockItem(tx, ctx.clubId, id);
      await tx.update(inventoryItems).set({ qtyAvailable: item.qtyAvailable + body.quantity, unitCost: body.unitCost ?? item.unitCost, updatedAt: new Date() }).where(eq(inventoryItems.id, id));
      const [lot] = await tx.insert(inventoryLots).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, itemId: id, quantity: body.quantity, unitCost: body.unitCost ?? null, supplier: body.supplier ?? null, documentRef: body.documentRef ?? null, receivedOn: body.receivedOn }).returning({ id: inventoryLots.id });
      await tx.insert(inventoryMovements).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, itemId: id, type: 'lot_in', quantity: body.quantity, createdBy: req.authUser!.id });
      const unitCost = body.unitCost ?? item.unitCost;
      if (unitCost && Number(unitCost) > 0) {
        const { record } = await import('../finance/ledger.js');
        await record({ tenantId: ctx.tenantId, clubId: ctx.clubId, direction: 'expense', categoryCode: item.kind === 'apparel' ? 'apparel' : 'equipment', amount: (Number(unitCost) * body.quantity).toFixed(2), currency: (await tx.query.tenants.findFirst({ where: eq(tenants.id, ctx.tenantId) }))!.currency, occurredOn: body.receivedOn, description: `Compra lote ${item.sku}`, sourceType: 'inventory_lot', sourceId: lot.id, createdBy: req.authUser!.id }, tx);
      }
    });
    return reply.status(201).send({ ok: true });
  });

  // Write off
  app.post('/:clubId/inventory/items/:id/write-offs', { preHandler: [authenticate, clubContext, requirePermission('inventory.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ quantity: z.number().int().positive(), reason: z.string().min(1) }).parse(req.body);
    await db.transaction(async (tx) => {
      const item = await lockItem(tx, ctx.clubId, id);
      if (item.qtyAvailable < body.quantity) throw new AppError('INSUFFICIENT_STOCK', 409, 'Insufficient stock', { available: item.qtyAvailable });
      await tx.update(inventoryItems).set({ qtyAvailable: item.qtyAvailable - body.quantity, updatedAt: new Date() }).where(eq(inventoryItems.id, id));
      await tx.insert(inventoryMovements).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, itemId: id, type: 'write_off', quantity: body.quantity, reason: body.reason, createdBy: req.authUser!.id });
    });
    return reply.status(201).send({ ok: true });
  });

  // Loan out
  app.post('/:clubId/inventory/items/:id/loans', { preHandler: [authenticate, clubContext, requirePermission('inventory.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ quantity: z.number().int().positive(), recipient: recipientSchema, divisionId: z.string().uuid().optional(), dueOn: z.string().optional() }).parse(req.body);
    const loan = await db.transaction(async (tx) => {
      const item = await lockItem(tx, ctx.clubId, id);
      if (item.qtyAvailable < body.quantity) throw new AppError('INSUFFICIENT_STOCK', 409, 'Insufficient stock', { available: item.qtyAvailable });
      if (body.recipient.type !== 'other' && !body.recipient.id) throw new AppError('RECIPIENT_REQUIRED', 422, 'Recipient id required');
      await tx.update(inventoryItems).set({ qtyAvailable: item.qtyAvailable - body.quantity, qtyOnLoan: item.qtyOnLoan + body.quantity, updatedAt: new Date() }).where(eq(inventoryItems.id, id));
      const [l] = await tx.insert(inventoryLoans).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, itemId: id, quantity: body.quantity, recipientType: body.recipient.type, recipientId: body.recipient.id ?? null, divisionId: body.divisionId ?? null, dueOn: body.dueOn ?? null, status: 'open' }).returning();
      await tx.insert(inventoryMovements).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, itemId: id, type: 'loan_out', quantity: body.quantity, recipientType: body.recipient.type, recipientId: body.recipient.id ?? null, divisionId: body.divisionId ?? null, loanId: l.id, createdBy: req.authUser!.id });
      return l;
    });
    return reply.status(201).send(loan);
  });

  // Loan return
  app.post('/:clubId/inventory/loans/:lid/returns', { preHandler: [authenticate, clubContext, requirePermission('inventory.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const { lid } = z.object({ lid: z.string().uuid() }).parse(req.params);
    const body = z.object({ quantityReturned: z.number().int().min(0).default(0), quantityLost: z.number().int().min(0).default(0), note: z.string().optional() }).parse(req.body);
    if (body.quantityReturned + body.quantityLost <= 0) throw new AppError('VALIDATION_ERROR', 422, 'Return or loss must be > 0');
    await db.transaction(async (tx) => {
      const [loan] = await tx.select().from(inventoryLoans).where(and(eq(inventoryLoans.id, lid), eq(inventoryLoans.clubId, ctx.clubId))).for('update');
      if (!loan) throw new AppError('NOT_FOUND', 404, 'Loan not found');
      if (loan.status === 'returned' || loan.status === 'closed_with_loss') throw new AppError('LOAN_CLOSED', 409, 'Loan is closed');
      const pending = loan.quantity - loan.quantityReturned - loan.quantityLost;
      if (body.quantityReturned + body.quantityLost > pending) throw new AppError('RETURN_EXCEEDS_PENDING', 422, 'Return exceeds pending', { pending });
      const item = await lockItem(tx, ctx.clubId, loan.itemId);
      const newReturned = loan.quantityReturned + body.quantityReturned;
      const newLost = loan.quantityLost + body.quantityLost;
      const closed = newReturned + newLost >= loan.quantity;
      const status = closed ? (newLost > 0 && newReturned < loan.quantity ? 'closed_with_loss' : newLost > 0 ? 'closed_with_loss' : 'returned') : 'partially_returned';
      await tx.update(inventoryLoans).set({ quantityReturned: newReturned, quantityLost: newLost, status, updatedAt: new Date() }).where(eq(inventoryLoans.id, lid));
      await tx.update(inventoryItems).set({ qtyOnLoan: item.qtyOnLoan - (body.quantityReturned + body.quantityLost), qtyAvailable: item.qtyAvailable + body.quantityReturned, updatedAt: new Date() }).where(eq(inventoryItems.id, item.id));
      if (body.quantityReturned > 0) await tx.insert(inventoryMovements).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, itemId: item.id, type: 'loan_return', quantity: body.quantityReturned, loanId: lid, reason: body.note ?? null, createdBy: req.authUser!.id });
      if (body.quantityLost > 0) await tx.insert(inventoryMovements).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, itemId: item.id, type: 'loan_lost', quantity: body.quantityLost, loanId: lid, reason: body.note ?? null, createdBy: req.authUser!.id });
    });
    return reply.status(200).send({ ok: true });
  });

  // Permanent delivery
  app.post('/:clubId/inventory/items/:id/permanent-deliveries', { preHandler: [authenticate, clubContext, requirePermission('inventory.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ quantity: z.number().int().positive(), recipient: recipientSchema, divisionId: z.string().uuid().optional(), reason: z.string().optional() }).parse(req.body);
    await db.transaction(async (tx) => {
      const item = await lockItem(tx, ctx.clubId, id);
      if (item.qtyAvailable < body.quantity) throw new AppError('INSUFFICIENT_STOCK', 409, 'Insufficient stock', { available: item.qtyAvailable });
      await tx.update(inventoryItems).set({ qtyAvailable: item.qtyAvailable - body.quantity, updatedAt: new Date() }).where(eq(inventoryItems.id, id));
      await tx.insert(inventoryMovements).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, itemId: id, type: 'permanent_out', quantity: body.quantity, recipientType: body.recipient.type, recipientId: body.recipient.id ?? null, divisionId: body.divisionId ?? null, reason: body.reason ?? null, createdBy: req.authUser!.id });
    });
    return reply.status(201).send({ ok: true });
  });

  // Adjustment (club admin)
  app.post('/:clubId/inventory/items/:id/adjustments', { preHandler: [authenticate, clubContext, requirePermission('inventory.write')] }, async (req, reply) => {
    const ctx = req.ctx!; const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    if (!ctx.isClubAdmin && !ctx.isTenantAdmin) throw new AppError('FORBIDDEN', 403, 'Club admin required');
    const body = z.object({ direction: z.enum(['in', 'out']), quantity: z.number().int().positive(), reason: z.string().min(1) }).parse(req.body);
    await db.transaction(async (tx) => {
      const item = await lockItem(tx, ctx.clubId, id);
      if (body.direction === 'out' && item.qtyAvailable < body.quantity) throw new AppError('INSUFFICIENT_STOCK', 409, 'Insufficient stock', { available: item.qtyAvailable });
      const delta = body.direction === 'in' ? body.quantity : -body.quantity;
      await tx.update(inventoryItems).set({ qtyAvailable: item.qtyAvailable + delta, updatedAt: new Date() }).where(eq(inventoryItems.id, id));
      await tx.insert(inventoryMovements).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, itemId: id, type: body.direction === 'in' ? 'adjustment_in' : 'adjustment_out', quantity: body.quantity, reason: body.reason, createdBy: req.authUser!.id });
    });
    return reply.status(201).send({ ok: true });
  });

  // Maintenance (temporarily unavailable, max 5 days)
  app.post('/:clubId/inventory/items/:id/maintenance', { preHandler: [authenticate, clubContext, requirePermission('inventory.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const body = z.object({ quantity: z.number().int().positive(), returnOn: z.string().date(), note: z.string().max(255).optional() }).parse(req.body);
    const startedOn = new Date().toISOString().slice(0, 10);
    const start = new Date(startedOn + 'T00:00:00Z').getTime();
    const ret = new Date(body.returnOn + 'T00:00:00Z').getTime();
    const diffDays = Math.round((ret - start) / 86400000);
    if (diffDays < 0 || diffDays > 5) throw new AppError('VALIDATION_ERROR', 422, 'La fecha de retorno debe ser dentro de los próximos 5 días');
    const result = await db.transaction(async (tx) => {
      const item = await lockItem(tx, ctx.clubId, id);
      if (body.quantity > item.qtyAvailable) throw new AppError('INSUFFICIENT_STOCK', 409, 'Insufficient stock');
      await tx.update(inventoryItems).set({ qtyAvailable: item.qtyAvailable - body.quantity, updatedAt: new Date() }).where(eq(inventoryItems.id, id));
      const [maint] = await tx.insert(inventoryMaintenances).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, itemId: id, quantity: body.quantity, note: body.note ?? null, startedOn, returnOn: body.returnOn, createdBy: req.authUser!.id }).returning();
      const [m] = await tx.insert(inventoryMovements).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, itemId: id, type: 'maintenance_out', quantity: body.quantity, maintenanceId: maint.id, reason: body.note ?? null, createdBy: req.authUser!.id }).returning();
      return { maintenance: maint, movement: m };
    });
    return reply.status(201).send(result);
  });

  // Bulk delivery (all or nothing)
  app.post('/:clubId/inventory/bulk-deliveries', { preHandler: [authenticate, clubContext, requirePermission('inventory.write')] }, async (req, reply) => {
    const ctx = req.ctx!;
    const body = z.object({
      type: z.enum(['loan', 'permanent']),
      items: z.array(z.object({ itemId: z.string().uuid(), quantity: z.number().int().positive() })).min(1),
      recipients: z.array(recipientSchema).min(1),
      dueOn: z.string().optional(), divisionId: z.string().uuid().optional(),
    }).parse(req.body);
    const movements = await db.transaction(async (tx) => {
      const locked = new Map<string, any>();
      for (const it of body.items) {
        const item = await lockItem(tx, ctx.clubId, it.itemId);
        if (item.qtyAvailable < it.quantity) throw new AppError('INSUFFICIENT_STOCK', 409, 'Insufficient stock', { itemId: it.itemId, required: it.quantity, available: item.qtyAvailable });
        locked.set(it.itemId, item);
      }
      const created: any[] = [];
      for (const it of body.items) {
        const item = locked.get(it.itemId)!;
        if (body.type === 'permanent') {
          await tx.update(inventoryItems).set({ qtyAvailable: item.qtyAvailable - it.quantity, updatedAt: new Date() }).where(eq(inventoryItems.id, it.itemId));
          for (const r of body.recipients) {
            const [m] = await tx.insert(inventoryMovements).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, itemId: it.itemId, type: 'permanent_out', quantity: it.quantity, recipientType: r.type, recipientId: r.id ?? null, divisionId: body.divisionId ?? null, createdBy: req.authUser!.id }).returning();
            created.push(m);
          }
        } else {
          await tx.update(inventoryItems).set({ qtyAvailable: item.qtyAvailable - it.quantity, qtyOnLoan: item.qtyOnLoan + it.quantity, updatedAt: new Date() }).where(eq(inventoryItems.id, it.itemId));
          for (const r of body.recipients) {
            const [l] = await tx.insert(inventoryLoans).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, itemId: it.itemId, quantity: it.quantity, recipientType: r.type, recipientId: r.id ?? null, divisionId: body.divisionId ?? null, dueOn: body.dueOn ?? null, status: 'open' }).returning();
            const [m] = await tx.insert(inventoryMovements).values({ tenantId: ctx.tenantId, clubId: ctx.clubId, itemId: it.itemId, type: 'loan_out', quantity: it.quantity, recipientType: r.type, recipientId: r.id ?? null, divisionId: body.divisionId ?? null, loanId: l.id, createdBy: req.authUser!.id }).returning();
            created.push(m);
          }
        }
      }
      return created;
    });
    return reply.status(201).send({ movements });
  });

  // Movements & loans
  app.get('/:clubId/inventory/movements', { preHandler: [authenticate, clubContext, requirePermission('inventory.read')] }, async (req) => {
    const ctx = req.ctx!;
    const q = paginationQuerySchema.extend({ itemId: z.string().uuid().optional(), type: z.string().optional() }).parse(req.query);
    const where = [eq(inventoryMovements.clubId, ctx.clubId)];
    if (q.itemId) where.push(eq(inventoryMovements.itemId, q.itemId));
    if (q.type) where.push(eq(inventoryMovements.type, q.type as any));
    const { limit, offset } = pageToOffset(q);
    const rows = await db.select().from(inventoryMovements).where(and(...where)).orderBy(desc(inventoryMovements.createdAt)).limit(limit).offset(offset);
    const itemIds = [...new Set(rows.map((r) => r.itemId))];
    const items = itemIds.length ? await db.select({ id: inventoryItems.id, name: inventoryItems.name, sku: inventoryItems.sku }).from(inventoryItems).where(and(eq(inventoryItems.clubId, ctx.clubId), inArray(inventoryItems.id, itemIds))) : [];
    const itemMap = new Map(items.map((i) => [i.id, i]));
    const staffIds = [...new Set(rows.filter((r) => r.recipientType === 'staff' && r.recipientId).map((r) => r.recipientId!))];
    const athleteIds = [...new Set(rows.filter((r) => r.recipientType === 'athlete' && r.recipientId).map((r) => r.recipientId!))];
    const staffRows = staffIds.length ? await db.select({ id: staffMembers.id, firstName: staffMembers.firstName, lastName: staffMembers.lastName }).from(staffMembers).where(and(eq(staffMembers.tenantId, ctx.tenantId), inArray(staffMembers.id, staffIds))) : [];
    const athleteRows = athleteIds.length ? await db.select({ id: athletes.id, firstName: athletes.firstName, lastName: athletes.lastName }).from(athletes).where(and(eq(athletes.tenantId, ctx.tenantId), inArray(athletes.id, athleteIds))) : [];
    const staffMap = new Map(staffRows.map((s) => [s.id, `${s.firstName} ${s.lastName}`]));
    const athleteMap = new Map(athleteRows.map((a) => [a.id, `${a.firstName} ${a.lastName}`]));
    return rows.map((r) => {
      const it = itemMap.get(r.itemId);
      const recipientName = r.recipientType === 'staff' && r.recipientId ? staffMap.get(r.recipientId) : r.recipientType === 'athlete' && r.recipientId ? athleteMap.get(r.recipientId) : undefined;
      return { ...r, itemName: it?.name ?? null, itemSku: it?.sku ?? null, recipientName: recipientName ?? null };
    });
  });
  app.get('/:clubId/inventory/loans', { preHandler: [authenticate, clubContext, requirePermission('inventory.read')] }, async (req) => {
    const ctx = req.ctx!;
    const q = z.object({ status: z.enum(['open', 'overdue', 'returned']).optional() }).parse(req.query);
    const where = [eq(inventoryLoans.clubId, ctx.clubId)];
    if (q.status === 'open') where.push(eq(inventoryLoans.status, 'open'));
    else if (q.status === 'returned') where.push(eq(inventoryLoans.status, 'returned'));
    else if (q.status === 'overdue') { where.push(eq(inventoryLoans.status, 'open')); where.push(lt(inventoryLoans.dueOn, today())); }
    return db.select().from(inventoryLoans).where(and(...where));
  });
};
import { beforeEach, describe, expect, it } from 'vitest';
import { app, resetDb } from './setup.js';
import { createTenantAndClub } from './factories.js';

beforeEach(async () => { await resetDb(); });

async function setup() {
  const { owner, club } = await createTenantAndClub(app);
  const h = { authorization: `Bearer ${owner}` };
  const cat = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/inventory/categories`, headers: h, payload: { name: 'Uniformes', kind: 'apparel' } })).json();
  return { owner, club, h, categoryId: cat.id as string };
}

async function makeItem(clubId: string, h: any, categoryId: string, sku: string, qty: number) {
  const r = await app.inject({ method: 'POST', url: `/api/v1/clubs/${clubId}/inventory/items`, headers: h, payload: {
    categoryId, sku, name: `Item ${sku}`, kind: 'apparel', initialQuantity: qty,
  } });
  return r.json();
}

describe('inventory', () => {
  it('alta, lote, préstamo, devolución parcial con pérdida y cierre', async () => {
    const { club, h, categoryId } = await setup();
    const item = await makeItem(club.id, h, categoryId, 'SKU1', 10);
    await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/inventory/items/${item.id}/lots`, headers: h, payload: { quantity: 5, receivedOn: '2026-01-01' } });
    const loan = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/inventory/items/${item.id}/loans`, headers: h, payload: { quantity: 4, recipient: { type: 'athlete', id: '00000000-0000-0000-0000-000000000001' }, dueOn: '2026-12-01' } })).json();
    const r1 = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/inventory/loans/${loan.id}/returns`, headers: h, payload: { quantityReturned: 2, quantityLost: 1 } });
    expect(r1.statusCode).toBe(200);
    const loans = (await app.inject({ url: `/api/v1/clubs/${club.id}/inventory/loans`, headers: h })).json();
    expect(loans.length).toBe(1);
    const r2 = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/inventory/loans/${loan.id}/returns`, headers: h, payload: { quantityReturned: 1 } });
    expect(r2.statusCode).toBe(200);
    const all = (await app.inject({ url: `/api/v1/clubs/${club.id}/inventory/loans`, headers: h })).json();
    expect(all.find((l: any) => l.id === loan.id).status).toBe('closed_with_loss');
  });

  it('stock insuficiente → 409', async () => {
    const { club, h, categoryId } = await setup();
    const item = await makeItem(club.id, h, categoryId, 'SKU2', 1);
    const r = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/inventory/items/${item.id}/write-offs`, headers: h, payload: { quantity: 5, reason: 'prueba' } });
    expect(r.statusCode).toBe(409);
    expect(r.json().error.code).toBe('INSUFFICIENT_STOCK');
  });

  it('concurrencia sobre el último ítem: 2 bajas de 1 → 1 OK y 1 409', async () => {
    const { club, h, categoryId } = await setup();
    const item = await makeItem(club.id, h, categoryId, 'LAST', 1);
    const mk = () => app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/inventory/items/${item.id}/write-offs`, headers: h, payload: { quantity: 1, reason: 'race' } });
    const [a, b] = await Promise.all([mk(), mk()]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([201, 409]);
  });
it('bulk todo o nada: si un ítem no alcanza, no se mueve nada', async () => {
    const { club, h, categoryId } = await setup();
    const a = await makeItem(club.id, h, categoryId, 'A', 5);
    const b = await makeItem(club.id, h, categoryId, 'B', 0);
    const r = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/inventory/bulk-deliveries`, headers: h, payload: {
      type: 'permanent', items: [{ itemId: a.id, quantity: 5 }, { itemId: b.id, quantity: 100 }], recipients: [{ type: 'other', name: 'X' }],
    } });
    expect(r.statusCode).toBe(409);
    const items = (await app.inject({ url: `/api/v1/clubs/${club.id}/inventory/items`, headers: h })).json();
    expect(items.find((i: any) => i.id === a.id).qtyAvailable).toBe(5);
  });
});
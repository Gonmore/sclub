import { beforeEach, describe, expect, it } from 'vitest';
import { app, resetDb } from './setup.js';
import { createTenantAndClub } from './factories.js';

beforeEach(async () => { await resetDb(); });

async function setup() {
  const { owner, club } = await createTenantAndClub(app);
  const h = { authorization: `Bearer ${owner}` };
  const div = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/divisions`, headers: h, payload: { branch: 'male', name: 'Sub-15', kind: 'youth' } })).json();
  const athlete = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/athletes`, headers: h, payload: {
    firstName: 'Juan', lastName: 'Pérez', documentType: 'CI', documentNumber: '1', birthDate: '2000-01-01', sex: 'male',
    guardians: [], roster: { divisionId: div.id, joinedOn: '2020-01-01' },
  } })).json();
  await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/finance/fee-plans`, headers: h, payload: { divisionId: div.id, name: 'Mensualidad', amount: '200.00', dueDay: 5, validFrom: '2020-01-01' } });
  return { owner, club, h, div, athleteId: athlete.id as string };
}

describe('finance', () => {
  it('genera 1 cargo por atleta/periodo e idempotente', async () => {
    const { club, h } = await setup();
    const r1 = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/finance/fee-charges/generate`, headers: h, payload: { period: '2026-11' } });
    expect(r1.statusCode).toBe(200);
    expect(r1.json().created).toBe(1);
    const r2 = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/finance/fee-charges/generate`, headers: h, payload: { period: '2026-11' } });
    expect(r2.json().skippedExisting).toBe(1);
  });

  it('beca 100% ⇒ waived', async () => {
    const { club, h, athleteId } = await setup();
    await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/finance/exceptions`, headers: h, payload: { athleteId, type: 'scholarship', scholarshipPercent: '100', reason: 'beca', validFrom: '2020-01-01' } });
    const g = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/finance/fee-charges/generate`, headers: h, payload: { period: '2026-11' } });
    expect(g.json().waived).toBe(1);
    const list = (await app.inject({ url: `/api/v1/clubs/${club.id}/finance/fee-charges?period=2026-11`, headers: h })).json();
    expect(list.data[0].status).toBe('waived');
  });

  it('pagos: sobrepago 409, parcial y total; dashboard = ledger', async () => {
    const { club, h } = await setup();
    await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/finance/fee-charges/generate`, headers: h, payload: { period: '2026-11' } });
    const list = (await app.inject({ url: `/api/v1/clubs/${club.id}/finance/fee-charges?period=2026-11`, headers: h })).json();
    const chargeId = list.data[0].id;
    const over = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/finance/fee-charges/${chargeId}/payments`, headers: h, payload: { amount: '500.00', method: 'cash', paidAt: new Date().toISOString() } });
    expect(over.statusCode).toBe(409);
    const p1 = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/finance/fee-charges/${chargeId}/payments`, headers: h, payload: { amount: '50.00', method: 'cash', paidAt: new Date().toISOString() } });
    expect(p1.statusCode).toBe(201);
    const p2 = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/finance/fee-charges/${chargeId}/payments`, headers: h, payload: { amount: '150.00', method: 'cash', paidAt: new Date().toISOString() } });
    expect(p2.statusCode).toBe(201);
    const dash = (await app.inject({ url: `/api/v1/clubs/${club.id}/finance/dashboard`, headers: h })).json();
    expect(dash.income).toBe('200.00');
    expect(dash.net).toBe('200.00');
  });

  it('pago concurrente sobre el mismo cargo: 1 OK y 1 409', async () => {
    const { club, h } = await setup();
    await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/finance/fee-charges/generate`, headers: h, payload: { period: '2026-11' } });
    const list = (await app.inject({ url: `/api/v1/clubs/${club.id}/finance/fee-charges?period=2026-11`, headers: h })).json();
    const chargeId = list.data[0].id;
    const mk = () => app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/finance/fee-charges/${chargeId}/payments`, headers: h, payload: { amount: '200.00', method: 'cash', paidAt: new Date().toISOString() } });
    const [a, b] = await Promise.all([mk(), mk()]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([201, 409]);
  });
it('lote con unitCost genera egreso equipment', async () => {
    const { club, h } = await setup();
    const cat = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/inventory/categories`, headers: h, payload: { name: 'Activos', kind: 'asset' } })).json();
    const item = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/inventory/items`, headers: h, payload: { categoryId: cat.id, sku: 'E1', name: 'Pelota', kind: 'asset', initialQuantity: 0 } })).json();
    const lot = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/inventory/items/${item.id}/lots`, headers: h, payload: { quantity: 2, unitCost: '100.00', receivedOn: '2026-11-01' } });
    expect(lot.statusCode).toBe(201);
    const dash = (await app.inject({ url: `/api/v1/clubs/${club.id}/finance/dashboard`, headers: h })).json();
    expect(dash.expense).toBe('200.00');
  });

  it('anulación de transacción manual deja el ledger consistente', async () => {
    const { club, h } = await setup();
    const tx = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/finance/transactions`, headers: h, payload: { direction: 'income', categoryCode: 'other_income', amount: '100.00', occurredOn: '2026-11-01', description: 'manual' } })).json();
    const v = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/finance/transactions/${tx.id}/void`, headers: h, payload: { reason: 'error' } });
    expect(v.statusCode).toBe(200);
    const dash = (await app.inject({ url: `/api/v1/clubs/${club.id}/finance/dashboard`, headers: h })).json();
    expect(dash.net).toBe('0.00');
  });
});
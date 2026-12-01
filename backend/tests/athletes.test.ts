import { beforeEach, describe, expect, it } from 'vitest';
import { app, resetDb } from './setup.js';
import { createTenantAndClub } from './factories.js';

beforeEach(async () => { await resetDb(); });

async function setup() {
  const { tenant, owner, club } = await createTenantAndClub(app);
  const h = { authorization: `Bearer ${owner}` };
  const div = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/divisions`, headers: h, payload: { branch: 'male', name: 'Sub-15', kind: 'youth', birthYearFrom: 2010, birthYearTo: 2015 } })).json();
  return { tenant, owner, club, h, divisionId: div.id as string };
}

const base = (divisionId: string, over: any = {}) => ({
  firstName: 'Juan', lastName: 'Pérez', documentType: 'CI', documentNumber: '123', birthDate: '2012-05-01', sex: 'male',
  guardians: [{ fullName: 'Ana', relationship: 'mother', phone: '700', isPrimary: true }],
  roster: { divisionId, joinedOn: '2026-01-01', jerseyNumber: 10 },
  ...over,
});

describe('athletes', () => {
  it('crea atleta con tutor e inscripción (201)', async () => {
    const { club, h, divisionId } = await setup();
    const r = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/athletes`, headers: h, payload: base(divisionId) });
    expect(r.statusCode).toBe(201);
  });

  it('documento duplicado → 409', async () => {
    const { club, h, divisionId } = await setup();
    await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/athletes`, headers: h, payload: base(divisionId) });
    const r = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/athletes`, headers: h, payload: base(divisionId) });
    expect(r.statusCode).toBe(409);
    expect(r.json().error.code).toBe('ATHLETE_DOCUMENT_EXISTS');
  });

  it('menor sin tutor → 422 GUARDIAN_REQUIRED', async () => {
    const { club, h, divisionId } = await setup();
    const r = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/athletes`, headers: h, payload: base(divisionId, { guardians: [] }) });
    expect(r.statusCode).toBe(422);
    expect(r.json().error.code).toBe('GUARDIAN_REQUIRED');
  });

  it('año fuera de categoría → 422 y allowOutOfCategory lo permite', async () => {
    const { club, h, divisionId } = await setup();
    const bad = base(divisionId, { birthDate: '2000-01-01', documentNumber: '999' });
    const r = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/athletes`, headers: h, payload: bad });
    expect(r.statusCode).toBe(422);
    const ok = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/athletes`, headers: h, payload: { ...bad, allowOutOfCategory: true } });
    expect(ok.statusCode).toBe(201);
  });

  it('sexo no coincide con rama → 422', async () => {
    const { club, h, divisionId } = await setup();
    const r = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/athletes`, headers: h, payload: base(divisionId, { sex: 'female' }) });
    expect(r.statusCode).toBe(422);
    expect(r.json().error.code).toBe('SEX_BRANCH_MISMATCH');
  });

  it('dorsal duplicado en la división → 409', async () => {
    const { club, h, divisionId } = await setup();
    await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/athletes`, headers: h, payload: base(divisionId) });
    const r = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/athletes`, headers: h, payload: base(divisionId, { documentNumber: '124', roster: { divisionId, joinedOn: '2026-01-01', jerseyNumber: 10 } }) });
    expect(r.statusCode).toBe(409);
    expect(r.json().error.code).toBe('JERSEY_NUMBER_TAKEN');
  });
});
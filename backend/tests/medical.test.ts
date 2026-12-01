import { beforeEach, describe, expect, it } from 'vitest';
import { app, resetDb } from './setup.js';
import { createTenantAndClub } from './factories.js';

beforeEach(async () => { await resetDb(); });

async function setup() {
  const { owner, club } = await createTenantAndClub(app);
  const h = { authorization: `Bearer ${owner}` };
  await app.inject({ method: 'PUT', url: `/api/v1/clubs/${club.id}/modules/history`, headers: h });
  const div = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/divisions`, headers: h, payload: { branch: 'male', name: 'Sub-15', kind: 'youth' } })).json();
  const athlete = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/athletes`, headers: h, payload: { firstName: 'Juan', lastName: 'Pérez', documentType: 'CI', documentNumber: '1', birthDate: '2000-01-01', sex: 'male', guardians: [], roster: { divisionId: div.id, joinedOn: '2020-01-01' } } })).json();
  return { owner, club, h, athleteId: athlete.id as string };
}

describe('medical', () => {
  it('perfil y resumen de disponibilidad', async () => {
    const { club, h, athleteId } = await setup();
    const p = await app.inject({ method: 'PUT', url: `/api/v1/clubs/${club.id}/athletes/${athleteId}/medical/profile`, headers: h, payload: { bloodType: 'O+', allergies: 'ninguna' } });
    expect(p.statusCode).toBe(200);
    let s = (await app.inject({ url: `/api/v1/clubs/${club.id}/athletes/${athleteId}/medical/summary`, headers: h })).json();
    expect(s.availability).toBe('available');
    const inj = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/athletes/${athleteId}/medical/injuries`, headers: h, payload: { occurredOn: '2026-01-01', context: 'training', bodyPart: 'rodilla', injuryType: 'esguince', severity: 'moderate' } });
    expect(inj.statusCode).toBe(201);
    s = (await app.inject({ url: `/api/v1/clubs/${club.id}/athletes/${athleteId}/medical/summary`, headers: h })).json();
    expect(s.availability).toBe('injured');
  });
});
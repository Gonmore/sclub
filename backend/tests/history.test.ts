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
  const season = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/seasons`, headers: h, payload: { name: '2026', startsOn: '2026-01-01', endsOn: '2026-12-31' } })).json();
  const opp = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/opponents`, headers: h, payload: { name: 'Rival' } })).json();
  const comp = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions`, headers: h, payload: { seasonId: season.id, divisionId: div.id, name: 'Liga', format: 'league', legs: 1, opponentIds: [opp.id] } })).json();
  const match = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions/${comp.competition.id}/matches`, headers: h, payload: { stageId: comp.stages[0].id, homeTeamId: comp.teams[0], awayTeamId: comp.teams[1] } })).json();
  const disc = (await app.inject({ url: '/api/v1/disciplines', headers: h })).json().find((d: any) => d.code === 'football');
  const eventType = (await app.inject({ url: `/api/v1/disciplines/${disc.id}`, headers: h })).json().eventTypes[0];
  return { owner, club, h, div, athleteId: athlete.id as string, seasonId: season.id as string, matchId: match.id as string, eventTypeId: eventType.id as string };
}

describe('sports history', () => {
  it('callups y eventos; evento de rival con atleta → 422', async () => {
    const { club, h, matchId, athleteId, eventTypeId } = await setup();
    const c = await app.inject({ method: 'PUT', url: `/api/v1/clubs/${club.id}/matches/${matchId}/callups`, headers: h, payload: { athletes: [{ athleteId }] } });
    expect(c.statusCode).toBe(200);
    const ev = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/matches/${matchId}/events`, headers: h, payload: { id: crypto.randomUUID(), eventTypeId, period: '1H', minute: 10, teamSide: 'own', athleteId } });
    expect(ev.statusCode).toBe(201);
    const bad = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/matches/${matchId}/events`, headers: h, payload: { id: crypto.randomUUID(), eventTypeId, period: '1H', minute: 12, teamSide: 'opponent', athleteId } });
    expect(bad.statusCode).toBe(422);
  });

  it('cierre de temporada genera snapshots', async () => {
    const { club, h, seasonId, matchId } = await setup();
    await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/matches/${matchId}/status`, headers: h, payload: { status: 'cancelled' } });
    const r = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/seasons/${seasonId}/close`, headers: h });
    expect(r.statusCode).toBe(200);
    const rep = await app.inject({ url: `/api/v1/clubs/${club.id}/reports/history?seasonId=${seasonId}`, headers: h });
    expect(rep.statusCode).toBe(200);
  });
});
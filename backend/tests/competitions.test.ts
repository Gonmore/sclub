import { beforeEach, describe, expect, it } from 'vitest';
import { app, resetDb } from './setup.js';
import { createTenantAndClub } from './factories.js';

beforeEach(async () => { await resetDb(); });

async function setup() {
  const { tenant, owner, club } = await createTenantAndClub(app);
  const h = { authorization: `Bearer ${owner}` };
  const div = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/divisions`, headers: h, payload: { branch: 'male', name: 'Sub-15', kind: 'youth' } })).json();
  const season = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/seasons`, headers: h, payload: { name: '2026', startsOn: '2026-01-01', endsOn: '2026-12-31' } })).json();
  await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/seasons/${season.id}/activate`, headers: h });
  const o1 = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/opponents`, headers: h, payload: { name: 'Rival A' } })).json();
  const o2 = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/opponents`, headers: h, payload: { name: 'Rival B' } })).json();
  return { tenant, owner, club, h, divisionId: div.id as string, seasonId: season.id as string, o1: o1.id as string, o2: o2.id as string };
}

describe('competitions', () => {
  it('crea liga, genera fixture (3 equipos → 3 partidos) y tabla', async () => {
    const { club, h, divisionId, seasonId, o1, o2 } = await setup();
    const comp = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions`, headers: h, payload: {
      seasonId, divisionId, name: 'Liga 2026', format: 'league', legs: 1, opponentIds: [o1, o2],
    } })).json();
    expect(comp.competition.format).toBe('league');
    const stageId = comp.stages[0].id;
    const fx = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions/${comp.competition.id}/fixtures/generate`, headers: h, payload: { stageId, startDate: '2026-02-01', intervalDays: 7 } });
    expect(fx.statusCode).toBe(201);
    expect(fx.json().created).toBe(3);
    const ms = (await app.inject({ url: `/api/v1/clubs/${club.id}/matches?competitionId=${comp.competition.id}`, headers: h })).json();
    expect(ms.length).toBe(3);
    const res = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/matches/${ms[0].id}/result`, headers: h, payload: { homeScore: 2, awayScore: 1 } });
    expect(res.statusCode).toBe(200);
    const table = (await app.inject({ url: `/api/v1/clubs/${club.id}/competitions/${comp.competition.id}/standings?stageId=${stageId}`, headers: h })).json();
    expect(table.length).toBe(3);
    const totalPlayed = table.reduce((a: number, r: any) => a + r.played, 0);
    expect(totalPlayed).toBe(2);
  });

  it('cierre de temporada con partidos abiertos → 409', async () => {
    const { club, h, divisionId, seasonId, o1, o2 } = await setup();
    const comp = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions`, headers: h, payload: { seasonId, divisionId, name: 'Liga', format: 'league', legs: 1, opponentIds: [o1, o2] } })).json();
    await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions/${comp.competition.id}/fixtures/generate`, headers: h, payload: { stageId: comp.stages[0].id, startDate: '2026-02-01' } });
    const r = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/seasons/${seasonId}/close`, headers: h });
    expect(r.statusCode).toBe(409);
    expect(r.json().error.code).toBe('SEASON_HAS_OPEN_MATCHES');
  });

  it('legs=2 genera doble vuelta (3 equipos → 6 partidos)', async () => {
    const { club, h, divisionId, seasonId, o1, o2 } = await setup();
    const comp = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions`, headers: h, payload: { seasonId, divisionId, name: 'Liga 2v', format: 'league', legs: 2, opponentIds: [o1, o2] } })).json();
    const fx = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions/${comp.competition.id}/fixtures/generate`, headers: h, payload: { stageId: comp.stages[0].id, startDate: '2026-02-01', intervalDays: 7 } });
    expect(fx.json().created).toBe(6);
  });

  it('MATCH_LOCKED al crear partido en temporada cerrada', async () => {
    const { club, h, divisionId, seasonId, o1 } = await setup();
    const comp = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions`, headers: h, payload: { seasonId, divisionId, name: 'Copa', format: 'knockout', legs: 1, opponentIds: [o1], knockoutTeams: 2 } })).json();
    await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/seasons/${seasonId}/close`, headers: h });
    const r = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions/${comp.competition.id}/matches`, headers: h, payload: { stageId: comp.stages[0].id, homeTeamId: comp.teams[0], awayTeamId: comp.teams[1] } });
    expect(r.statusCode).toBe(409);
    expect(r.json().error.code).toBe('MATCH_LOCKED');
  });

  it('friendly no genera tabla', async () => {
    const { club, h, divisionId, seasonId, o1 } = await setup();
    const comp = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions`, headers: h, payload: { seasonId, divisionId, name: 'Amistoso', format: 'friendly', legs: 1, opponentIds: [] } })).json();
    const table = await app.inject({ url: `/api/v1/clubs/${club.id}/competitions/${comp.competition.id}/standings`, headers: h });
    expect(table.json()).toEqual([]);
  });

  it('opponent PATCH y DELETE (desactiva)', async () => {
    const { club, h, o1 } = await setup();
    const p = await app.inject({ method: 'PATCH', url: `/api/v1/clubs/${club.id}/opponents/${o1}`, headers: h, payload: { city: 'La Paz' } });
    expect(p.statusCode).toBe(200);
    const d = await app.inject({ method: 'DELETE', url: `/api/v1/clubs/${club.id}/opponents/${o1}`, headers: h });
    expect(d.statusCode).toBe(200);
    expect(d.json()).toEqual({ deactivated: true });
  });
it('config premios/descensos, rivales copy/relegate/promote y fixture replace', async () => {
    const { club, h, divisionId, seasonId, o1 } = await setup();
    const comp = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions`, headers: h, payload: {
      seasonId, divisionId, name: 'Liga Config', format: 'league', legs: 1, opponentIds: [o1],
      prizes: [{ position: 1, sporting: 'Copa', economic: '1000.00' }], relegations: { directTo: 2, indirectTo: 3 },
    } })).json();
    const detail = (await app.inject({ url: `/api/v1/clubs/${club.id}/competitions/${comp.competition.id}`, headers: h })).json();
    expect(detail.competition.prizes.length).toBe(1);
    const opp1 = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/opponents`, headers: h, payload: { name: 'Rival X' } })).json();
    const add = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions/${comp.competition.id}/rivals`, headers: h, payload: { opponentId: opp1.id } });
    expect(add.statusCode).toBe(201);
    const rel = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions/${comp.competition.id}/rivals/${add.json().id}/relegate`, headers: h });
    expect(rel.json().status).toBe('relegated');
    const o2 = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/opponents`, headers: h, payload: { name: 'Ascendido Y' } })).json();
    const pro = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions/${comp.competition.id}/rivals/promote`, headers: h, payload: { opponentId: o2.id } });
    expect(pro.json().status).toBe('promoted');
  });

  it('fixture: segunda generación sin replace → 409, con replace → 201', async () => {
    const { club, h, divisionId, seasonId, o1 } = await setup();
    const comp = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions`, headers: h, payload: { seasonId, divisionId, name: 'Liga FX', format: 'league', legs: 1, opponentIds: [o1] } })).json();
    const stageId = comp.stages[0].id;
    const g1 = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions/${comp.competition.id}/fixtures/generate`, headers: h, payload: { stageId, startDate: '2026-02-01' } });
    expect(g1.statusCode).toBe(201);
    const g2 = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions/${comp.competition.id}/fixtures/generate`, headers: h, payload: { stageId, startDate: '2026-02-01' } });
    expect(g2.statusCode).toBe(409);
    const g3 = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions/${comp.competition.id}/fixtures/generate`, headers: h, payload: { stageId, startDate: '2026-02-01', replace: true } });
    expect(g3.statusCode).toBe(201);
  });

it('knockout exige penales si hay empate', async () => {
    const { club, h, divisionId, seasonId, o1 } = await setup();
    const comp = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions`, headers: h, payload: { seasonId, divisionId, name: 'Copa', format: 'knockout', legs: 1, opponentIds: [o1], knockoutTeams: 2 } })).json();
    const m = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/competitions/${comp.competition.id}/matches`, headers: h, payload: { stageId: comp.stages[0].id, homeTeamId: comp.teams[0], awayTeamId: comp.teams[1] } })).json();
    const noPen = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/matches/${m.id}/result`, headers: h, payload: { homeScore: 1, awayScore: 1 } });
    expect(noPen.statusCode).toBe(422);
    expect(noPen.json().error.code).toBe('PENALTIES_REQUIRED');
    const withPen = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/matches/${m.id}/result`, headers: h, payload: { homeScore: 1, awayScore: 1, homePenalties: 4, awayPenalties: 3 } });
    expect(withPen.statusCode).toBe(200);
  });
});
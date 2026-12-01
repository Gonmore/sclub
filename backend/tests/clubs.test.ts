import { beforeEach, describe, expect, it } from 'vitest';
import { app, resetDb } from './setup.js';
import { createUser, login } from './factories.js';

beforeEach(async () => { await resetDb(); });

async function setupTenant(maxClubs = 2, maxModules = 1) {
  await createUser({ email: 'pa@sclub.test', password: 'Pa123!', isPlatformAdmin: true });
  const pa = await login(app, 'pa@sclub.test', 'Pa123!');
  const res = await app.inject({
    method: 'POST', url: '/api/v1/platform/tenants',
    headers: { authorization: `Bearer ${pa}` },
    payload: {
      name: 'Club Demo', slug: 'club-demo', maxClubs, maxModulesPerClub: maxModules,
      owner: { email: 'owner@sclub.test', fullName: 'Owner', password: 'Owner123!' },
    },
  });
  expect(res.statusCode).toBe(201);
  const tenant = res.json().tenant;
  const owner = await login(app, 'owner@sclub.test', 'Owner123!');
  const disc = await app.inject({ url: '/api/v1/disciplines', headers: { authorization: `Bearer ${owner}` } });
  const football = disc.json().find((d: any) => d.code === 'football');
  if (!football) console.error('DISC DEBUG', disc.statusCode, disc.body);
  return { tenant, owner, footballId: football.id as string };
}

describe('clubs & modules quota', () => {
  it('crea club y respeta cupo de clubes (409)', async () => {
    const { tenant, owner, footballId } = await setupTenant(2, 1);
    const body = { name: 'Club A', slug: 'club-a', disciplineId: footballId };
    const r1 = await app.inject({ method: 'POST', url: `/api/v1/tenants/${tenant.id}/clubs`, headers: { authorization: `Bearer ${owner}` }, payload: body });
    expect(r1.statusCode).toBe(201);
    const r2 = await app.inject({ method: 'POST', url: `/api/v1/tenants/${tenant.id}/clubs`, headers: { authorization: `Bearer ${owner}` }, payload: { ...body, name: 'Club B', slug: 'club-b' } });
    expect(r2.statusCode).toBe(201);
    const r3 = await app.inject({ method: 'POST', url: `/api/v1/tenants/${tenant.id}/clubs`, headers: { authorization: `Bearer ${owner}` }, payload: { ...body, name: 'Club C', slug: 'club-c' } });
    expect(r3.statusCode).toBe(409);
    expect(r3.json().error.code).toBe('QUOTA_CLUBS_EXCEEDED');
    expect(r3.json().error.details).toEqual({ limit: 2, used: 2 });
  });

  it('activa módulos hasta el cupo (409 al exceder) y conserva datos al desactivar', async () => {
    const { tenant, owner, footballId } = await setupTenant(2, 1);
    const club = (await app.inject({ method: 'POST', url: `/api/v1/tenants/${tenant.id}/clubs`, headers: { authorization: `Bearer ${owner}` }, payload: { name: 'Club A', slug: 'club-a', disciplineId: footballId } })).json();
    const put = (code: string) => app.inject({ method: 'PUT', url: `/api/v1/clubs/${club.id}/modules/${code}`, headers: { authorization: `Bearer ${owner}` } });
    expect((await put('attendance')).statusCode).toBe(200);
    const over = await put('finance');
    expect(over.statusCode).toBe(409);
    expect(over.json().error.code).toBe('QUOTA_MODULES_EXCEEDED');
    expect((await app.inject({ method: 'DELETE', url: `/api/v1/clubs/${club.id}/modules/attendance`, headers: { authorization: `Bearer ${owner}` } })).statusCode).toBe(204);
    expect((await put('finance')).statusCode).toBe(200);
  });

  it('crea divisiones y personal con asignación', async () => {
    const { tenant, owner, footballId } = await setupTenant(2, 2);
    const club = (await app.inject({ method: 'POST', url: `/api/v1/tenants/${tenant.id}/clubs`, headers: { authorization: `Bearer ${owner}` }, payload: { name: 'Club A', slug: 'club-a', disciplineId: footballId } })).json();
    const div = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/divisions`, headers: { authorization: `Bearer ${owner}` }, payload: { branch: 'male', name: 'Sub-15', kind: 'youth', birthYearFrom: 2010, birthYearTo: 2015 } });
    expect(div.statusCode).toBe(201);
    const divisionId = div.json().id;
    const roles = (await app.inject({ url: `/api/v1/tenants/${tenant.id}/staff-roles`, headers: { authorization: `Bearer ${owner}` } })).json();
    const dt = roles.find((r: any) => r.code === 'dt');
    const staff = await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/staff`, headers: { authorization: `Bearer ${owner}` }, payload: {
      firstName: 'Juan', lastName: 'Pérez', email: 'dt@sclub.test', isClubAdmin: true,
      assignments: [{ divisionId, staffRoleId: dt.id, startsOn: '2026-01-01', isHead: true }],
    } });
    expect(staff.statusCode).toBe(201);
  });

  it('aislamiento por tenant: club ajeno responde 404', async () => {
    const { tenant, owner, footballId } = await setupTenant(2, 2);
    const club = (await app.inject({ method: 'POST', url: `/api/v1/tenants/${tenant.id}/clubs`, headers: { authorization: `Bearer ${owner}` }, payload: { name: 'Club A', slug: 'club-a', disciplineId: footballId } })).json();
    await createUser({ email: 'other@sclub.test', password: 'Other123!' });
    const other = await login(app, 'other@sclub.test', 'Other123!');
    const res = await app.inject({ url: `/api/v1/clubs/${club.id}/divisions`, headers: { authorization: `Bearer ${other}` } });
    expect(res.statusCode).toBe(404);
  });
});
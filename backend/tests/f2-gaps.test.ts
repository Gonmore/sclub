import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { app, resetDb } from './setup.js';
import { createUser, createTenantAndClub, login } from './factories.js';
import { db } from '../src/db/client.js';
import { staffMembers, tenantMemberships } from '../src/db/schema/index.js';

beforeEach(async () => { await resetDb(); });

describe('F2 gaps', () => {
  it('cupo de clubes con concurrencia: 2 peticiones, 1 cupo → 1 OK y 1 409', async () => {
    const { tenant, owner, footballId } = await createTenantAndClub(app, { maxClubs: 1, withClub: false });
    const mk = (slug: string) => app.inject({
      method: 'POST', url: `/api/v1/tenants/${tenant.id}/clubs`,
      headers: { authorization: `Bearer ${owner}` },
      payload: { name: `Club ${slug}`, slug, disciplineId: footballId },
    });
    const [a, b] = await Promise.all([mk('race-a'), mk('race-b')]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([201, 409]);
  });

  it('requireModule responde 403 MODULE_NOT_ENABLED si el módulo no está activo', async () => {
    const { tenant, club } = await createTenantAndClub(app);
    const { requireModule } = await import('../src/plugins/tenant-context.js');
    const req: any = {
      ctx: { tenantId: tenant.id, clubId: club.id, userId: 'u', isTenantAdmin: false, isClubAdmin: false, perms: new Map(), allowedDivisions: new Set() },
    };
    await expect(requireModule('attendance')(req, {} as any)).rejects.toMatchObject({ code: 'MODULE_NOT_ENABLED' });
  });

  it('QUOTA_BELOW_USAGE al bajar cupos por debajo del uso actual', async () => {
    const { tenant, pa, owner, club, footballId } = await createTenantAndClub(app, { maxClubs: 3, maxModules: 2 });
    await app.inject({ method: 'POST', url: `/api/v1/tenants/${tenant.id}/clubs`, headers: { authorization: `Bearer ${owner}` }, payload: { name: 'Club 2', slug: `club2-${Date.now()}`, disciplineId: footballId } });
    await app.inject({ method: 'PUT', url: `/api/v1/clubs/${club.id}/modules/attendance`, headers: { authorization: `Bearer ${owner}` } });
    const h = { authorization: `Bearer ${pa}` };
    const r1 = await app.inject({ method: 'PATCH', url: `/api/v1/platform/tenants/${tenant.id}`, headers: h, payload: { maxClubs: 1 } });
    expect(r1.statusCode).toBe(409);
    expect(r1.json().error.code).toBe('QUOTA_BELOW_USAGE');
    expect(r1.json().error.details.field).toBe('maxClubs');
    const r2 = await app.inject({ method: 'PATCH', url: `/api/v1/platform/tenants/${tenant.id}`, headers: h, payload: { maxModulesPerClub: 0 } });
    expect(r2.statusCode).toBe(409);
    expect(r2.json().error.details.field).toBe('maxModulesPerClub');
    const r3 = await app.inject({ method: 'PATCH', url: `/api/v1/platform/tenants/${tenant.id}`, headers: h, payload: { maxClubs: 2, maxModulesPerClub: 1 } });
    expect(r3.statusCode).toBe(200);
  });

  it('aislamiento por división: un DT de Sub-19 no ve Sub-15', async () => {
    const { tenant, owner, club } = await createTenantAndClub(app, { maxModules: 2 });
    const h = { authorization: `Bearer ${owner}` };
    const d19 = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/divisions`, headers: h, payload: { branch: 'male', name: 'Sub-19', kind: 'youth' } })).json();
    const d15 = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/divisions`, headers: h, payload: { branch: 'male', name: 'Sub-15', kind: 'youth' } })).json();
    const roles = (await app.inject({ url: `/api/v1/tenants/${tenant.id}/staff-roles`, headers: h })).json();
    const dt = roles.find((r: any) => r.code === 'dt');
    const staff = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/staff`, headers: h, payload: {
      firstName: 'DT', lastName: 'Uno', email: 'dt@sclub.test', isClubAdmin: false,
      assignments: [{ divisionId: d19.id, staffRoleId: dt.id, startsOn: '2026-01-01' }],
    } })).json();
    const u = await createUser({ email: 'dtlogin@sclub.test', password: 'Dt123!' });
    await db.update(staffMembers).set({ userId: u.id }).where(eq(staffMembers.id, staff.id));
    await db.insert(tenantMemberships).values({ tenantId: tenant.id, userId: u.id, role: 'member', isActive: true });
    const dtToken = await login(app, 'dtlogin@sclub.test', 'Dt123!');

    const divs = (await app.inject({ url: `/api/v1/clubs/${club.id}/divisions`, headers: { authorization: `Bearer ${dtToken}` } })).json();
    expect(divs.map((d: any) => d.id)).toEqual([d19.id]);
    const staffList = (await app.inject({ url: `/api/v1/clubs/${club.id}/staff`, headers: { authorization: `Bearer ${dtToken}` } })).json();
    expect(staffList.map((s: any) => s.id)).toContain(staff.id);
    expect(d15.id).not.toBe(d19.id);
  });
});
import { beforeEach, describe, expect, it } from 'vitest';
import { app, resetDb } from './setup.js';
import { createUser } from './factories.js';

beforeEach(async () => { await resetDb(); });

async function token(email: string, password: string) {
  const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email, password } });
  return r.json().accessToken as string;
}

const valid = {
  name: 'Club Demo', slug: 'club-demo', maxClubs: 3, maxModulesPerClub: 2,
  owner: { email: 'owner@sclub.test', fullName: 'Owner', password: 'Owner123!' },
};

describe('platform tenants', () => {
  it('guard PA: usuario normal recibe 403', async () => {
    await createUser({ email: 'user@sclub.test', password: 'User123!' });
    const t = await token('user@sclub.test', 'User123!');
    const res = await app.inject({ url: '/api/v1/platform/tenants', headers: { authorization: `Bearer ${t}` } });
    expect(res.statusCode).toBe(403);
  });

  it('PA crea tenant (201) y slug duplicado da 409', async () => {
    await createUser({ email: 'pa@sclub.test', password: 'Pa123!', isPlatformAdmin: true });
    const t = await token('pa@sclub.test', 'Pa123!');
    const r1 = await app.inject({ method: 'POST', url: '/api/v1/platform/tenants', headers: { authorization: `Bearer ${t}` }, payload: valid });
    expect(r1.statusCode).toBe(201);
    const r2 = await app.inject({ method: 'POST', url: '/api/v1/platform/tenants', headers: { authorization: `Bearer ${t}` }, payload: valid });
    expect(r2.statusCode).toBe(409);
    expect(r2.json().error.code).toBe('SLUG_TAKEN');
  });

  it('cupo inválido (maxClubs 0 / maxModules 4) da 400', async () => {
    await createUser({ email: 'pa2@sclub.test', password: 'Pa123!', isPlatformAdmin: true });
    const t = await token('pa2@sclub.test', 'Pa123!');
    const bad1 = await app.inject({ method: 'POST', url: '/api/v1/platform/tenants', headers: { authorization: `Bearer ${t}` }, payload: { ...valid, slug: 'bad-1', maxClubs: 0 } });
    expect(bad1.statusCode).toBe(400);
    const bad2 = await app.inject({ method: 'POST', url: '/api/v1/platform/tenants', headers: { authorization: `Bearer ${t}` }, payload: { ...valid, slug: 'bad-2', maxModulesPerClub: 4 } });
    expect(bad2.statusCode).toBe(400);
  });

  });

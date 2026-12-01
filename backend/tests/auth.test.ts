import { beforeEach, describe, expect, it } from 'vitest';
import { app, resetDb } from './setup.js';
import { createUser } from './factories.js';

beforeEach(async () => { await resetDb(); });

describe('auth', () => {
  it('login OK devuelve token y cookie', async () => {
    await createUser({ email: 'ok@sclub.test', password: 'Secret123!' });
    const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login',
      payload: { email: 'ok@sclub.test', password: 'Secret123!' } });
    expect(res.statusCode).toBe(200);
    expect(res.json().accessToken).toBeTruthy();
    expect(res.headers['set-cookie']).toBeDefined();
  });

  it('login KO credenciales inválidas', async () => {
    await createUser({ email: 'ko@sclub.test', password: 'Secret123!' });
    const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login',
      payload: { email: 'ko@sclub.test', password: 'incorrecta' } });
    expect(res.statusCode).toBe(401);
    expect(res.json().error.code).toBe('INVALID_CREDENTIALS');
  });

  it('refresh rota y detecta reutilización (revoca familia)', async () => {
    await createUser({ email: 'rot@sclub.test', password: 'Secret123!' });
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login',
      payload: { email: 'rot@sclub.test', password: 'Secret123!' } });
    const oldCookie = login.headers['set-cookie'] as string;

    const r1 = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', headers: { cookie: oldCookie } });
    expect(r1.statusCode).toBe(200);
    const newCookie = r1.headers['set-cookie'] as string;

    const r2 = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', headers: { cookie: oldCookie } });
    expect(r2.statusCode).toBe(401);
    expect(r2.json().error.code).toBe('REFRESH_INVALID');

    const r3 = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', headers: { cookie: newCookie } });
    expect(r3.statusCode).toBe(401);
  });
});

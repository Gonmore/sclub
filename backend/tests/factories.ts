import { db } from '../src/db/client.js';
import { users } from '../src/db/schema/platform.js';
import { hashPassword } from '../src/lib/crypto.js';

export async function createUser(input: {
  email: string;
  password?: string;
  isPlatformAdmin?: boolean;
  fullName?: string;
}) {
  const passwordHash = input.password ? await hashPassword(input.password) : null;
  const [u] = await db.insert(users).values({
    email: input.email.toLowerCase(),
    fullName: input.fullName ?? input.email,
    passwordHash,
    isPlatformAdmin: input.isPlatformAdmin ?? false,
    isActive: true,
  }).returning();
  return u;
}

export async function login(app: any, email: string, password: string): Promise<string> {
  const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email, password } });
  if (r.statusCode !== 200) throw new Error(`login failed: ${r.statusCode} ${r.body}`);
  return r.json().accessToken;
}

export async function createTenantAndClub(app: any, opts: { maxClubs?: number; maxModules?: number; slug?: string; clubSlug?: string; withClub?: boolean } = {}) {
  const slug = opts.slug ?? `t-${Date.now()}`;
  await createUser({ email: 'pa@sclub.test', password: 'Pa123!', isPlatformAdmin: true });
  const pa = await login(app, 'pa@sclub.test', 'Pa123!');
  const res = await app.inject({
    method: 'POST', url: '/api/v1/platform/tenants',
    headers: { authorization: `Bearer ${pa}` },
    payload: {
      name: 'Tenant Test', slug, maxClubs: opts.maxClubs ?? 3, maxModulesPerClub: opts.maxModules ?? 2,
      owner: { email: 'owner@sclub.test', fullName: 'Owner', password: 'Owner123!' },
    },
  });
  if (res.statusCode !== 201) throw new Error(`tenant create failed: ${res.statusCode} ${res.body}`);
  const tenant = res.json().tenant;
  const owner = await login(app, 'owner@sclub.test', 'Owner123!');
  const disc = await app.inject({ url: '/api/v1/disciplines', headers: { authorization: `Bearer ${owner}` } });
  const football = disc.json().find((d: any) => d.code === 'football');
  if (opts.withClub === false) return { tenant, owner, pa, footballId: football.id as string, club: null as any };
  const clubRes = await app.inject({
    method: 'POST', url: `/api/v1/tenants/${tenant.id}/clubs`,
    headers: { authorization: `Bearer ${owner}` },
    payload: { name: 'Club Test', slug: opts.clubSlug ?? `c-${Date.now()}`, disciplineId: football.id },
  });
  if (clubRes.statusCode !== 201) throw new Error(`club create failed: ${clubRes.statusCode} ${clubRes.body}`);
  return { tenant, owner, pa, footballId: football.id as string, club: clubRes.json() };
}
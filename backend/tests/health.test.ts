import { describe, expect, it } from 'vitest';
import { app } from './setup.js';

describe('health', () => {
  it('returns health payload shape', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect([200, 503]).toContain(res.statusCode);
    const body = res.json();
    expect(body).toHaveProperty('status');
    expect(body).toHaveProperty('db');
  });
});

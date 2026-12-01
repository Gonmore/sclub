import { beforeEach, describe, expect, it } from 'vitest';
import { app, resetDb } from './setup.js';
import { createTenantAndClub } from './factories.js';
import { registerReportProvider } from '../src/modules/reports/registry.js';

beforeEach(async () => { await resetDb(); });

describe('reports base', () => {
  it('tabs incluye base y pestañas de módulos activos con permiso', async () => {
    const { owner, club } = await createTenantAndClub(app);
    const h = { authorization: `Bearer ${owner}` };
    registerReportProvider({ module: 'attendance', tabKey: 'attendance', label: 'Asistencia', permission: 'attendance.read', basePath: '/attendance' });
    let tabs = (await app.inject({ url: `/api/v1/clubs/${club.id}/reports/tabs`, headers: h })).json();
    expect(tabs).toEqual([{ key: 'base', label: 'Base' }]);
    await app.inject({ method: 'PUT', url: `/api/v1/clubs/${club.id}/modules/attendance`, headers: h });
    tabs = (await app.inject({ url: `/api/v1/clubs/${club.id}/reports/tabs`, headers: h })).json();
    expect(tabs.map((t: any) => t.key)).toContain('attendance');
  });

  it('base/roster exporta CSV con BOM', async () => {
    const { owner, club } = await createTenantAndClub(app);
    const h = { authorization: `Bearer ${owner}` };
    const res = await app.inject({ url: `/api/v1/clubs/${club.id}/reports/base/roster?format=csv`, headers: h });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.body.charCodeAt(0)).toBe(0xfeff);
  });
});
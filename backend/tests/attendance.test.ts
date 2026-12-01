import { beforeEach, describe, expect, it } from 'vitest';
import { app, resetDb } from './setup.js';
import { createTenantAndClub } from './factories.js';
import { signPublicToken } from '../src/lib/public-token.js';

beforeEach(async () => { await resetDb(); });

async function setup(opts: { locationRequired?: boolean } = {}) {
  const { owner, club, tenant } = await createTenantAndClub(app);
  const h = { authorization: `Bearer ${owner}` };
  const div = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/divisions`, headers: h, payload: { branch: 'male', name: 'Sub-15', kind: 'youth' } })).json();
  const venue = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/venues`, headers: h, payload: { name: 'Cancha', latitude: '-16.5', longitude: '-68.1' } })).json();
  const athlete = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/athletes`, headers: h, payload: {
    firstName: 'Juan', lastName: 'Pérez', documentType: 'CI', documentNumber: '1', birthDate: '2000-01-01', sex: 'male',
    guardians: [], roster: { divisionId: div.id, joinedOn: '2020-01-01' },
  } })).json();
  const now = new Date();
  const start = new Date(now.getTime() - 5 * 60_000).toISOString();
  const end = new Date(now.getTime() + 60 * 60_000).toISOString();
  const mk = async (title: string) => {
    const s = (await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/attendance/sessions`, headers: h, payload: {
      title, eventType: 'training', divisionIds: [div.id], venueId: venue.id,
      scheduledStart: start, scheduledEnd: end, geofenceRadiusMeters: 150, locationRequired: opts.locationRequired ?? true,
    } })).json();
    await app.inject({ method: 'POST', url: `/api/v1/clubs/${club.id}/attendance/sessions/${s.id}/open`, headers: h });
    return s;
  };
  const session = await mk('Entreno');
  return { owner, club, tenantId: tenant.id as string, h, div, venue, session, athleteId: athlete.id as string, mk };
}

async function locate(clubId: string, tenantId: string, athleteId: string, body: any) {
  const token = await signPublicToken({ scope: 'attendance_locate', athleteId, tenantId, scanAt: new Date().toISOString() });
  return app.inject({ method: 'POST', url: '/api/v1/public/attendance/locate', headers: { authorization: `Bearer ${token}` }, payload: body });
}

describe('attendance', () => {
  it('dentro del geofence → present', async () => {
    const { club, tenantId, athleteId } = await setup();
    const r = await locate(club.id, tenantId, athleteId, { lat: -16.5, lng: -68.1, accuracy: 20 });
    expect(r.statusCode).toBe(201);
    expect(r.json().results[0].status).toBe('present');
  });

  it('fuera del geofence → 422 OUT_OF_GEOFENCE', async () => {
    const { club, tenantId, athleteId } = await setup();
    const r = await locate(club.id, tenantId, athleteId, { lat: -17.5, lng: -69.1, accuracy: 20 });
    expect(r.statusCode).toBe(422);
    expect(r.json().error.code).toBe('OUT_OF_GEOFENCE');
  });

  it('precisión demasiado mala → LOCATION_TOO_IMPRECISE', async () => {
    const { club, tenantId, athleteId } = await setup();
    const r = await locate(club.id, tenantId, athleteId, { lat: -16.5, lng: -68.1, accuracy: 5000 });
    expect(r.statusCode).toBe(422);
    expect(r.json().error.code).toBe('LOCATION_TOO_IMPRECISE');
  });

  it('dos sesiones paralelas A/B → marca en ambas', async () => {
    const { club, tenantId, athleteId, mk } = await setup();
    await mk('Entreno B');
    const r = await locate(club.id, tenantId, athleteId, { lat: -16.5, lng: -68.1, accuracy: 20 });
    expect(r.statusCode).toBe(201);
    expect(r.json().results.length).toBe(2);
  });

  it('locationRequired=false → marca por tiempo sin geofence', async () => {
    const { club, tenantId, athleteId } = await setup({ locationRequired: false });
    const r = await locate(club.id, tenantId, athleteId, { lat: 0, lng: 0, accuracy: 20 });
    expect(r.statusCode).toBe(201);
    expect(r.json().results[0].status).toBe('present');
  });

  it('reporte de asistencia por sesiones', async () => {
    const { club, tenantId, athleteId, h } = await setup();
    await locate(club.id, tenantId, athleteId, { lat: -16.5, lng: -68.1, accuracy: 20 });
    const rep = await app.inject({ url: `/api/v1/clubs/${club.id}/reports/attendance`, headers: h });
    expect(rep.statusCode).toBe(200);
    expect(rep.json().rows.length).toBeGreaterThan(0);
  });
});
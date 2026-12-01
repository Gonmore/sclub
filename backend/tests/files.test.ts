import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { app, resetDb } from './setup.js';
import { createTenantAndClub } from './factories.js';
import { db } from '../src/db/client.js';
import { files } from '../src/db/schema/index.js';
import { s3Internal } from '../src/lib/s3.js';

beforeEach(async () => { await resetDb(); });

describe('files presign/confirm', () => {
  it('presign devuelve uploadUrl y confirm falla si no se subió', async () => {
    const { owner, club } = await createTenantAndClub(app);
    const h = { authorization: `Bearer ${owner}` };
    const pre = await app.inject({ method: 'POST', url: '/api/v1/files/presign', headers: h, payload: {
      purpose: 'staff_photo', clubId: club.id, fileName: 'foto.png', mimeType: 'image/png', sizeBytes: 100,
    } });
    expect(pre.statusCode).toBe(201);
    const body = pre.json();
    expect(body.uploadUrl).toBeTruthy();
    const conf = await app.inject({ method: 'POST', url: `/api/v1/files/${body.fileId}/confirm`, headers: h });
    expect(conf.statusCode).toBe(409);
    expect(conf.json().error.code).toBe('FILE_NOT_UPLOADED');
  });

  it('confirm OK tras subir el objeto (MinIO interno) y url prefirmada', async () => {
    const { owner, club } = await createTenantAndClub(app);
    const h = { authorization: `Bearer ${owner}` };
    const pre = await app.inject({ method: 'POST', url: '/api/v1/files/presign', headers: h, payload: {
      purpose: 'staff_photo', clubId: club.id, fileName: 'foto.png', mimeType: 'image/png', sizeBytes: 100,
    } });
    const { fileId } = pre.json();
    const file = await db.query.files.findFirst({ where: eq(files.id, fileId) });
    try {
      await s3Internal().send(new PutObjectCommand({ Bucket: file!.bucket, Key: file!.objectKey, Body: Buffer.alloc(100), ContentType: 'image/png' }));
    } catch (e: any) {
      console.warn('MinIO no disponible, se omite el round-trip:', e?.message);
      return;
    }
    const conf = await app.inject({ method: 'POST', url: `/api/v1/files/${fileId}/confirm`, headers: h });
    expect(conf.statusCode).toBe(200);
    const url = await app.inject({ url: `/api/v1/files/${fileId}/url`, headers: h });
    expect(url.statusCode).toBe(200);
    expect(url.json().url).toBeTruthy();
  });
});
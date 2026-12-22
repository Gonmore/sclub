import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { files, clubs } from '../../db/schema/index.js';
import { authenticate } from '../../plugins/auth.js';
import { AppError } from '../../lib/errors.js';
import { env } from '../../config/env.js';
import { headObject, presignGet, presignPut } from '../../lib/s3.js';

const IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp'];
const DOC_MIME = ['application/pdf', ...IMAGE_MIME];

const presignSchema = z.object({
  purpose: z.enum(['club_logo', 'opponent_logo', 'athlete_photo', 'staff_photo', 'absence_attachment', 'medical_document', 'finance_attachment', 'sponsorship_contract', 'other', 'club_photo', 'division_photo', 'athlete_photo_extra', 'athlete_document']),
  clubId: z.string().uuid().optional(),
  fileName: z.string().min(1).max(255),
  mimeType: z.string(),
  sizeBytes: z.number().int().positive(),
});

function ext(name: string): string {
  const m = /\.([a-zA-Z0-9]+)$/.exec(name);
  return m ? m[1].toLowerCase() : 'bin';
}

function assertMime(purpose: string, mime: string, size: number) {
  const isImage = IMAGE_MIME.includes(mime);
  const isDoc = DOC_MIME.includes(mime);
  if (purpose === 'medical_document' || purpose === 'finance_attachment' || purpose === 'sponsorship_contract' || purpose === 'absence_attachment' || purpose === 'athlete_document') {
    if (!isDoc) throw new AppError('FILE_TYPE_NOT_ALLOWED', 422, 'File type not allowed');
    if (size > env.UPLOAD_MAX_MB_DOCUMENT * 1024 * 1024) throw new AppError('FILE_TOO_LARGE', 422, 'File too large');
    return;
  }
  if (!isImage) throw new AppError('FILE_TYPE_NOT_ALLOWED', 422, 'File type not allowed');
  if (size > env.UPLOAD_MAX_MB_IMAGE * 1024 * 1024) throw new AppError('FILE_TOO_LARGE', 422, 'File too large');
}

export const filesRoutes: FastifyPluginAsync = async (app) => {
  app.post('/presign', { preHandler: [authenticate] }, async (req, reply) => {
    const body = presignSchema.parse(req.body);
    assertMime(body.purpose, body.mimeType, body.sizeBytes);
    if (!body.clubId) throw new AppError('VALIDATION_ERROR', 422, 'clubId is required');
    const club = await db.query.clubs.findFirst({ where: eq(clubs.id, body.clubId) });
    if (!club) throw new AppError('NOT_FOUND', 404, 'Club not found');
    const tenantId = club.tenantId;
    const now = new Date();
    const yyyy = now.getUTCFullYear();
    const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
    const key = `tenants/${tenantId}/clubs/${body.clubId ?? 'none'}/${body.purpose}/${yyyy}/${mm}/${crypto.randomUUID()}.${ext(body.fileName)}`;
    const [file] = await db.insert(files).values({
      tenantId, clubId: body.clubId ?? null, purpose: body.purpose, bucket: env.S3_BUCKET,
      objectKey: key, originalName: body.fileName, mimeType: body.mimeType, sizeBytes: body.sizeBytes,
      status: 'pending', uploadedByUserId: req.authUser!.id,
    }).returning();
    const uploadUrl = await presignPut(env.S3_BUCKET, key, body.mimeType);
    return reply.status(201).send({ fileId: file.id, uploadUrl, method: 'PUT', headers: { 'Content-Type': body.mimeType }, expiresAt: new Date(Date.now() + env.S3_PRESIGN_TTL_SECONDS * 1000).toISOString() });
  });

  app.post('/:id/confirm', { preHandler: [authenticate] }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const file = await db.query.files.findFirst({ where: eq(files.id, id) });
    if (!file) throw new AppError('NOT_FOUND', 404, 'File not found');
    let head;
    try {
      head = await headObject(file.bucket, file.objectKey);
    } catch {
      throw new AppError('FILE_NOT_UPLOADED', 409, 'File not uploaded');
    }
    if ((head.ContentLength ?? 0) !== file.sizeBytes) throw new AppError('FILE_MISMATCH', 422, 'Size mismatch');
    const [updated] = await db.update(files).set({ status: 'ready', confirmedAt: new Date() }).where(eq(files.id, id)).returning();
    return updated;
  });

  app.get('/:id/url', { preHandler: [authenticate] }, async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const file = await db.query.files.findFirst({ where: eq(files.id, id) });
    if (!file || file.status === 'deleted') throw new AppError('NOT_FOUND', 404, 'File not found');
    if (file.purpose === 'medical_document' && !req.ctx?.perms.get('*')?.has('medical.read') && !req.ctx?.isTenantAdmin) {
      throw new AppError('FORBIDDEN', 403, 'Missing permission: medical.read');
    }
    const url = await presignGet(file.bucket, file.objectKey);
    return { url, expiresAt: new Date(Date.now() + env.S3_PRESIGN_TTL_SECONDS * 1000).toISOString() };
  });
};

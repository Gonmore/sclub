import { CreateBucketCommand, GetObjectCommand, HeadBucketCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../config/env.js';

let internal: S3Client | undefined;
let signing: S3Client | undefined;

export function s3Internal(): S3Client {
  if (internal) return internal;
  internal = new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
  });
  return internal;
}

export function s3Signing(): S3Client {
  if (signing) return signing;
  signing = new S3Client({
    endpoint: env.S3_PUBLIC_ENDPOINT,
    region: env.S3_REGION,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
  });
  return signing;
}

export async function ensureBucket(bucket: string) {
  try { await s3Internal().send(new HeadBucketCommand({ Bucket: bucket })); }
  catch { await s3Internal().send(new CreateBucketCommand({ Bucket: bucket })); }
}

export async function presignPut(bucket: string, key: string, mimeType: string, expiresIn = env.S3_PRESIGN_TTL_SECONDS) {
  await ensureBucket(bucket);
  const cmd = new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: mimeType });
  return getSignedUrl(s3Signing(), cmd, { expiresIn });
}

export async function presignGet(bucket: string, key: string, expiresIn = env.S3_PRESIGN_TTL_SECONDS) {
  const cmd = new GetObjectCommand({ Bucket: bucket, Key: key });
  return getSignedUrl(s3Signing(), cmd, { expiresIn });
}

export async function headObject(bucket: string, key: string) {
  const cmd = new HeadObjectCommand({ Bucket: bucket, Key: key });
  return s3Internal().send(cmd);
}
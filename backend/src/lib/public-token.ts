import { SignJWT, jwtVerify } from 'jose';
import { env } from '../config/env.js';

const secret = new TextEncoder().encode(env.PUBLIC_TOKEN_SECRET);

export type PublicTokenPayload = {
  scope: 'attendance_locate' | 'absence_request' | 'athlete_register';
  athleteId?: string;
  tenantId?: string;
  clubId?: string;
  scanAt?: string;
  name?: string;
  picture?: string;
  googleSub?: string;
};

export async function signPublicToken(payload: PublicTokenPayload): Promise<string> {
  return new SignJWT(payload as any)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${env.PUBLIC_TOKEN_TTL_MINUTES}m`)
    .sign(secret);
}

export async function verifyPublicToken(token: string): Promise<PublicTokenPayload> {
  const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
  return payload as unknown as PublicTokenPayload;
}
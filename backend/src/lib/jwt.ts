import { SignJWT, jwtVerify } from 'jose';
import { env } from '../config/env.js';

const secret = new TextEncoder().encode(env.JWT_ACCESS_SECRET);

export type AccessPayload = {
  sub: string;
  email: string;
  isPlatformAdmin: boolean;
  mustChangePassword: boolean;
};

export async function signAccessToken(payload: AccessPayload): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(env.JWT_ACCESS_TTL)
    .sign(secret);
}

export async function verifyAccessToken(token: string): Promise<AccessPayload & { exp?: number; iat?: number }> {
  const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
  return payload as AccessPayload & { exp?: number; iat?: number };
}

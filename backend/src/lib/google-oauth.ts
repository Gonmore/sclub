import { createHash } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env.js';

let client: OAuth2Client | undefined;

export function getGoogleClient(): OAuth2Client {
  if (client) return client;
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REDIRECT_URI) {
    throw new Error('Google OAuth is not configured');
  }
  client = new OAuth2Client({
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectUri: env.GOOGLE_REDIRECT_URI,
  });
  return client;
}

export function isGoogleConfigured(): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REDIRECT_URI);
}

function codeChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

export function buildGoogleAuthUrl(state: string, codeVerifier: string, nonce: string): string {
  const c = getGoogleClient();
  return c.generateAuthUrl({
    access_type: 'offline',
    scope: ['openid', 'email', 'profile'],
    prompt: 'select_account',
    state,
    nonce,
    code_challenge_method: 'S256' as any,
    code_challenge: codeChallenge(codeVerifier),
  } as any);
}

export async function exchangeGoogleCode(code: string, codeVerifier: string) {
  const c = getGoogleClient();
  const { tokens } = await c.getToken({ code, codeVerifier });
  if (!tokens.id_token) throw new Error('Missing id_token from Google');
  const ticket = await c.verifyIdToken({ idToken: tokens.id_token, audience: env.GOOGLE_CLIENT_ID });
  const payload = ticket.getPayload();
  if (!payload?.email || !payload.sub) throw new Error('Invalid Google token payload');
  return {
    email: payload.email.toLowerCase(),
    emailVerified: Boolean(payload.email_verified),
    sub: payload.sub,
    name: payload.name ?? payload.email,
    picture: payload.picture,
    nonce: payload.nonce,
  };
}

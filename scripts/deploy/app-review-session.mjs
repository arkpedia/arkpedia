import { createHmac } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';

export const REVIEW_PATH = '/__release-review';
export const REVIEW_ADMIN = 'https://admin.arkpedia.net';
export const REVIEW_COOKIE = '__Host-arkpedia-release-review';
export const reviewKey = (token, source) => createHmac('sha256', token).update('arkpedia-app-review:' + source).digest('hex');
const secret = key => Buffer.from(key, 'hex');

export function signReview(key, origin, kind, path, seconds) {
  return new SignJWT({ kind, path }).setProtectedHeader({ alg: 'HS256' }).setAudience(origin)
    .setIssuedAt().setExpirationTime(`${seconds}s`).sign(secret(key));
}

export async function verifyReview(ticket, key, origin, kind) {
  if (typeof ticket !== 'string' || ticket.length > 4096 || !/^[a-f0-9]{64}$/.test(key ?? '')) return null;
  try {
    const { payload } = await jwtVerify(ticket, secret(key), { algorithms: ['HS256'], audience: origin, requiredClaims: ['iat', 'exp'] });
    return payload.kind === kind && typeof payload.path === 'string' ? payload.path : null;
  } catch { return null; }
}

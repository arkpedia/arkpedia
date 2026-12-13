import type { IncomingHttpHeaders } from 'node:http';
import { LANGUAGE_CODE } from '@/lib/i18n/languages';
import type { D1Database, R2Bucket } from '@cloudflare/workers-types';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { NextApiRequest, NextApiResponse } from 'next';

interface DashboardEnv {
  ARKPEDIA_APP_REVIEW_KEY?: string;
  ARKPEDIA_ACCOUNTS_DB?: D1Database;
  ARKPEDIA_DEPLOYMENT_ROLE?: string;
  ARKPEDIA_AUTH_URL?: string;
  NEXT_INC_CACHE_R2_BUCKET?: R2Bucket;
  ARKPEDIA_DASHBOARD_ORIGIN?: string;
  ARKPEDIA_DASHBOARD_ACCESS_ISSUER?: string;
  ARKPEDIA_DASHBOARD_ACCESS_AUD?: string;
  ARKPEDIA_RELEASE_QUEUE_GITHUB_TOKEN?: string;
  ARKPEDIA_RELEASE_QUEUE_CHECKS_APP?: string;
  ARKPEDIA_APP_RELEASE_CLOUDFLARE_TOKEN?: string;
  /** Starts arkpedia-data's import for the story map refresh (lib/dashboard/storyMapRefreshServer.ts). */
  ARKPEDIA_CONTENT_REFRESH_GITHUB_TOKEN?: string;
}

export function dashboardEnv(): DashboardEnv {
  try {
    return getCloudflareContext().env as DashboardEnv;
  } catch {
    return {};
  }
}

export function dashboardOrigin(env: DashboardEnv): URL | null {
  try {
    const origin = new URL(env.ARKPEDIA_DASHBOARD_ORIGIN ?? '');
    const loopback = origin.hostname === 'localhost' || origin.hostname === '127.0.0.1';
    if (origin.protocol !== 'https:' && !(loopback && origin.protocol === 'http:')) return null;
    return origin.origin === env.ARKPEDIA_DASHBOARD_ORIGIN ? origin : null;
  } catch {
    return null;
  }
}

export function dashboardDatabase(env: DashboardEnv): D1Database | null {
  return dashboardOrigin(env) && env.ARKPEDIA_ACCOUNTS_DB || null;
}

export async function dashboardRequest(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  const env = dashboardEnv();
  const actor = await dashboardActor(env, req.headers);
  if (!actor) {
    res.status(403).end();
    return null;
  }
  return { env, actor };
}

export function acceptDashboardWrite(env: DashboardEnv, req: NextApiRequest, res: NextApiResponse): boolean {
  if (req.headers.origin !== dashboardOrigin(env)?.origin) {
    res.status(403).end();
    return false;
  }
  if (req.headers['content-type']?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
    res.status(415).end();
    return false;
  }
  return true;
}

const signingKeys = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export interface DashboardMember {
  actor: string;
  /** null is a full administrator. A restricted grant always names at least one language. */
  languages: string[] | null;
}

function reviewLanguage(code: unknown): code is string {
  return typeof code === 'string' && code !== 'en' && LANGUAGE_CODE.test(code);
}

export async function dashboardMember(env: DashboardEnv, headers: IncomingHttpHeaders): Promise<DashboardMember | null> {
  const origin = dashboardOrigin(env);
  const issuer = env.ARKPEDIA_DASHBOARD_ACCESS_ISSUER;
  const audience = env.ARKPEDIA_DASHBOARD_ACCESS_AUD;
  const token = headers['cf-access-jwt-assertion'];
  if (!origin || headers.host !== origin.host || !issuer || !audience ||
      !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer) ||
      typeof token !== 'string' || token.length > 8192) return null;

  try {
    let keys = signingKeys.get(issuer);
    if (!keys) {
      keys = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer), { timeoutDuration: 3000 });
      signingKeys.set(issuer, keys);
    }
    const { payload } = await jwtVerify(token, keys, {
      algorithms: ['RS256'],
      issuer,
      requiredClaims: ['exp', 'iat', 'sub', 'email', 'aud'],
    });
    // Accept a single verified destination. A JWT for any other application
    // only gets a role if that exact audience AND user are explicitly enrolled.
    const target = Array.isArray(payload.aud) && payload.aud.length === 1 ? payload.aud[0] : payload.aud;
    const email = payload.email;
    if (typeof target !== 'string' || typeof email !== 'string' || email.length > 254 || !/^[^@\s]+@[^@\s]+$/.test(email)) return null;
    if (target === audience) return { actor: email, languages: null };
    if (!/^[a-f0-9]{64}$/.test(target)) return null;
    const db = dashboardDatabase(env);
    if (!db) return null;
    const grant = await db.prepare('SELECT role, languages FROM translation_access WHERE audience = ? AND email = ?')
      .bind(target, email.toLowerCase()).first<{ role: string; languages: string }>();
    if (!grant) return null;
    const languages: unknown = JSON.parse(grant.languages);
    if (!Array.isArray(languages)) return null;
    if (grant.role === 'admin' && languages.length === 0) return { actor: email, languages: null };
    if (grant.role !== 'translator' || !languages.length || !languages.every(reviewLanguage)) return null;
    return { actor: email, languages };
  } catch {
    return null;
  }
}

export async function dashboardActor(env: DashboardEnv, headers: IncomingHttpHeaders): Promise<string | null> {
  const member = await dashboardMember(env, headers);
  return member?.languages === null ? member.actor : null;
}

export function canTranslate(member: DashboardMember, language: unknown): language is string {
  return reviewLanguage(language) && (member.languages === null || member.languages.includes(language));
}

/** Every translation endpoint enforces the locale on the server. Never use
 * this guard for language administration, bulk imports or unrelated editors. */
export async function translationRequest(req: NextApiRequest, res: NextApiResponse, language: unknown) {
  res.setHeader('Cache-Control', 'private, no-store');
  const env = dashboardEnv();
  const member = await dashboardMember(env, req.headers);
  if (!member || !canTranslate(member, language)) {
    res.status(403).end();
    return null;
  }
  return { env, actor: member.actor, language };
}

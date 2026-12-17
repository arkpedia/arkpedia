import type { NextApiRequest, NextApiResponse } from 'next';
import type { D1Database, RateLimit } from '@cloudflare/workers-types';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { allowOverlayCreation } from './overlayStore';

interface Env {
  ARKPEDIA_AUTH_URL: string;
  ARKPEDIA_ACCOUNTS_DB: D1Database;
  ACCOUNT_TRAFFIC_LIMIT: RateLimit;
  ACCOUNT_IP_LIMIT: RateLimit;
  BETTER_AUTH_SECRET: string;
}

function limited(res: NextApiResponse) {
  res.setHeader('Retry-After', '60');
  return void res.status(429).end();
}

// Both OBS endpoints have independent, namespaced limits and share the
// stricter link creation budget. Credentials only travel in JSON bodies.
export async function musicSessionRequest(req: NextApiRequest, res: NextApiResponse,
  namespace: 'music-overlay' | 'music-standalone', valid: (body: unknown) => boolean,
  run: (db: D1Database | null, now: number) => Promise<void>) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return void res.status(405).end();
  }
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') return void res.status(415).end();
  if (Object.keys(req.query).length || !valid(req.body)) return void res.status(400).end();

  let env: Env | undefined;
  try { env = getCloudflareContext().env as unknown as Env; }
  catch { /* Only loopback development and browser tests may run without a Worker. */ }
  if (!env) {
    const local = process.env.NODE_ENV === 'development' || process.env.ARKPEDIA_CONTENT_DISABLED === '1';
    if (!local || !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '')) return void res.status(503).end();
  }
  const now = Date.now();
  try {
    const origin = env ? env.ARKPEDIA_AUTH_URL : 'http://' + req.headers.host;
    if (!origin || origin !== req.headers.origin || new URL(origin).host !== req.headers.host) return void res.status(403).end();
    if (env) {
      const ip = req.headers['cf-connecting-ip'];
      if (!env.ARKPEDIA_ACCOUNTS_DB || !env.ACCOUNT_IP_LIMIT || !env.ACCOUNT_TRAFFIC_LIMIT ||
          !env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32 ||
          typeof ip !== 'string' || !/^[a-f\d:.]{3,45}$/i.test(ip)) return void res.status(503).end();
      if (!(await env.ACCOUNT_TRAFFIC_LIMIT.limit({ key: namespace })).success ||
          !(await env.ACCOUNT_IP_LIMIT.limit({ key: namespace + ':' + ip })).success) return limited(res);
      if (req.body.action === 'start' && !await allowOverlayCreation(env.ARKPEDIA_ACCOUNTS_DB, ip, env.BETTER_AUTH_SECRET, now)) return limited(res);
    }
    await run(env?.ARKPEDIA_ACCOUNTS_DB ?? null, now);
  } catch {
    return void res.status(503).end();
  }
}

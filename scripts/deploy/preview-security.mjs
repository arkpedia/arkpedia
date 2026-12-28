// Private release review and production ingress controls. Never log account URLs, cookies or request bodies.
import { canFramePath } from '../../lib/nav/wallPage.mjs';
import { releaseReviewOrigin } from './staged-release.mjs';

export const PREVIEW_CSP = "base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'";
// Observe script restrictions before enforcing them across the static/ISR site.
// No remote report endpoint: violations are inspected in browser QA, not sent with reader URLs.
export const PREVIEW_SCRIPT_POLICY = "script-src 'self' https://www.youtube.com https://s.ytimg.com https://player.twitch.tv https://embed.twitch.tv; object-src 'none'; base-uri 'self'";

const WALL_CSP = PREVIEW_CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self'");

function isLobbyDocument(request, url, response) {
  if (url.origin !== 'https://www.arkpedia.net' &&
      !(releaseReviewOrigin(url.origin) && url.hostname.endsWith('-release-review-arkpedia.cloudflare-1ff.workers.dev'))) return false;
  if (request.method !== 'GET' || !canFramePath(url.pathname) ||
      request.headers.get('sec-fetch-dest') !== 'iframe' ||
      request.headers.get('sec-fetch-site') !== 'same-origin' ||
      request.headers.get('sec-fetch-mode') !== 'navigate' ||
      response.status !== 200 || !/^text\/html(?:;|$)/i.test(response.headers.get('content-type') ?? '')) return false;
  // Review sends no-referrer, and readers can choose the same. If the browser
  // supplies a source, it must be the lobby or another reader page in the wall.
  const source = request.headers.get('referer');
  if (!source) return true;
  try {
    const referrer = new URL(source);
    return referrer.origin === url.origin && (referrer.pathname === '/landship' || canFramePath(referrer.pathname));
  } catch {
    return false;
  }
}

export async function protectPreviewRequest(request, env, run) {
  const url = new URL(request.url);
  let path = url.pathname;
  try { path = decodeURIComponent(path); } catch { /* The router rejects malformed paths. */ }
  let response;
  const accountRequest = /^\/api\/(auth|native-auth|cloud-account|account-profile|community)(\/|$)/.test(path) || path === '/api/account-import/replay-permit';
  if (accountRequest) {
    try {
      if (!env.ACCOUNT_TRAFFIC_LIMIT || !env.ACCOUNT_IP_LIMIT) throw Error('Missing account limiter');
      // A total cap also bounds unauthenticated traffic forwarded through another Worker.
      // Cross-zone Worker subrequests share CF's fixed IP, so do not treat it as an individual.
      const total = await env.ACCOUNT_TRAFFIC_LIMIT.limit({ key: 'accounts' });
      const ip = request.headers.get('cf-connecting-ip');
      const individual = !ip || ip === '2a06:98c0:3600::103' ? true
        : (await env.ACCOUNT_IP_LIMIT.limit({ key: ip })).success;
      if (!total.success || !individual) response = Response.json({ error: 'Too many account requests. Please wait a minute and try again.' }, {
        status: 429, headers: { 'retry-after': '60', 'cache-control': 'private, no-store' },
      });
    } catch {
      response = Response.json({ error: 'Accounts are temporarily unavailable. Your browser data is unchanged.' }, {
        status: 503, headers: { 'cache-control': 'private, no-store' },
      });
    }
  }
  response ??= await run();
  const headers = new Headers(response.headers);
  // Only a compatible front Worker consumes the internal ISR receipt.
  // Keep direct Worker, private review and legacy-reader responses clean.
  if (headers.has('x-arkpedia-edge-generation') &&
      (url.origin !== 'https://www.arkpedia.net' || request.headers.get('x-arkpedia-edge-receipts') !== '2')) {
    headers.delete('x-arkpedia-edge-generation');
  }
  if (accountRequest) {
    headers.set('cache-control', 'private, no-store');
    const vary = headers.get('vary');
    if (!vary?.split(',').some(value => value.trim().toLowerCase() === 'cookie')) headers.set('vary', vary ? `${vary}, Cookie` : 'Cookie');
  }
  headers.set('strict-transport-security', 'max-age=604800');
  // The front cache keys by URL, not Fetch Metadata. Never store a marked
  // response, even a denied one, or a direct visit could block the next iframe.
  const wall = url.searchParams.getAll('wall');
  if (wall.includes('landship')) headers.set('cache-control', 'private, no-store');
  const frame = wall.length === 1 && wall[0] === 'landship' && isLobbyDocument(request, url, response);
  headers.set('content-security-policy', frame ? WALL_CSP : PREVIEW_CSP);
  headers.set('content-security-policy-report-only', PREVIEW_SCRIPT_POLICY);
  if (/^\/api\/(?:auth|native-auth)(?:\/|$)/.test(path)) headers.set('referrer-policy', 'no-referrer');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

import preview, { DOQueueHandler, PreviewSelf } from './preview-worker.mjs';
import { REVIEW_ADMIN, REVIEW_PATH, signReview, verifyReview } from './app-review-session.mjs';

export { DOQueueHandler, PreviewSelf };

const cookie = '__Host-arkpedia-release-review';
const headers = { 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const key = env.ARKPEDIA_APP_REVIEW_KEY;
    if (request.method === 'POST' && url.pathname === REVIEW_PATH && request.headers.get('origin') === REVIEW_ADMIN
      && request.headers.get('content-type') === 'application/x-www-form-urlencoded') {
      const length = Number(request.headers.get('content-length'));
      if (!length || length > 4096) return new Response(null, { status: 403, headers });
      const form = new URLSearchParams(await request.text());
      const path = await verifyReview(form.get('ticket'), key, url.origin, 'ticket');
      const destination = path && new URL(path, url);
      if (!destination || destination.origin !== url.origin) return new Response(null, { status: 403, headers });
      const session = await signReview(key, url.origin, 'session', '/', 3600);
      return new Response(null, { status: 303, headers: { ...headers, location: destination.href,
        'set-cookie': `${cookie}=${session}; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=3600` } });
    }
    const token = (request.headers.get('cookie') ?? '').split(';').map(part => part.trim()).find(part => part.startsWith(cookie + '='))?.slice(cookie.length + 1);
    if (!await verifyReview(token, key, url.origin, 'session')) return new Response(null, { status: 403, headers });
    // This review copy has no production state or secrets. Keep editorial and
    // private account APIs off the review surface, even for signed-in editors.
    if (!['GET', 'HEAD'].includes(request.method) || /^\/(?:api|dashboard|dev)(?:\/|$)/i.test(decodeURIComponent(url.pathname))) {
      return new Response(null, { status: 404, headers });
    }
    const response = await preview.fetch(request, env, ctx);
    const privateHeaders = new Headers(response.headers);
    for (const [name, value] of Object.entries(headers)) privateHeaders.set(name, value);
    return new Response(response.body, { status: response.status, headers: privateHeaders });
  },
};

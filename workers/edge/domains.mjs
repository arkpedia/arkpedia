const PREVIEW_ORIGIN = 'https://arkpedia-gins.native-preview.arkpedia.net';

export function domainResponse(request) {
  const url = new URL(request.url);
  if (url.hostname === 'arkpedia.net') {
    url.protocol = 'https:';
    url.hostname = 'www.arkpedia.net';
    url.port = '';
    return Response.redirect(url.toString(), 308);
  }
  if (url.hostname !== 'preview.arkpedia.net') return null;
  const headers = { 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow' };
  let path = url.pathname;
  try { path = decodeURIComponent(path); }
  catch { return new Response('Invalid Preview path.', { status: 400, headers }); }
  // Native Preview custom domains accept browser requests but reject Worker
  // subrequests. Keep public links usable while callbacks and writes stay put.
  if (!['GET', 'HEAD'].includes(request.method) || /^\/(?:api|account)(?:\/|$)/i.test(path) || request.headers.has('authorization')) {
    return new Response('Shared Preview account and API access is temporarily unavailable.', { status: 503, headers });
  }
  const destination = new URL(PREVIEW_ORIGIN);
  destination.pathname = url.pathname;
  destination.search = url.search;
  return new Response(null, { status: 307, headers: { ...headers, location: destination.href, 'x-arkpedia-preview': 'native' } });
}

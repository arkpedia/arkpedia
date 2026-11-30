export function domainResponse(request, preview) {
  const url = new URL(request.url);
  if (url.hostname === 'arkpedia.net') {
    url.protocol = 'https:';
    url.hostname = 'www.arkpedia.net';
    url.port = '';
    return Response.redirect(url.toString(), 308);
  }
  if (url.hostname !== 'preview.arkpedia.net') return null;
  if (preview) return preview.fetch(request);
  return new Response('Preview is temporarily unavailable.', { status: 503,
    headers: { 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow' } });
}

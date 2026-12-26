export function domainResponse(request) {
  const url = new URL(request.url);
  if (url.hostname === 'arkpedia.net') {
    url.protocol = 'https:';
    url.hostname = 'www.arkpedia.net';
    url.port = '';
    return Response.redirect(url.toString(), 308);
  }
  return null;
}

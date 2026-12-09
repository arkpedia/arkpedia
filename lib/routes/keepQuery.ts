/**
 * A redirect's destination with the request's own query. next.config.js redirects carry the
 * query on their own; a page's getServerSideProps redirect does not, and a shared link would
 * lose what it asked for (a previewed language's ?lang=ja).
 */
export function keepQuery(destination: string, resolvedUrl: string): string {
  const at = resolvedUrl.indexOf('?');
  if (at < 0 || at === resolvedUrl.length - 1) return destination;
  return `${destination}${destination.includes('?') ? '&' : '?'}${resolvedUrl.slice(at + 1)}`;
}

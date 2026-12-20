import type { NextApiRequest, NextApiResponse } from 'next';

const PUBLIC_HOST = 'www.arkpedia.net';

/** Only the published English feed and production sponsor tables are anonymous.
 * Keep the host's normal credentials on Preview, including Access-protected sites. */
export function publicFeedOptions(signal: AbortSignal, localizedOrPreview = false, origin = location.origin): RequestInit {
  return { signal, credentials: !localizedOrPreview && origin === 'https://' + PUBLIC_HOST ? 'omit' : 'same-origin' };
}

export function cacheablePublicFeed(req: NextApiRequest, role: string | undefined) {
  return role === 'production' && process.env.NODE_ENV === 'production' && process.env.ARKPEDIA_PREVIEW !== '1'
    && req.headers.host === PUBLIC_HOST && !req.headers.authorization && !req.headers.cookie
    && !req.headers['cf-access-jwt-assertion'] && req.query.preview === undefined;
}

/**
 * A public read the Endfield site makes of www from its own origin. Nothing here depends on who
 * asks (no cookie is read or allowed), so any origin may read it. True when the request is a read
 * to answer; otherwise it has been answered.
 */
export function publicRead(req: NextApiRequest, res: NextApiResponse): boolean {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  res.setHeader('Allow', 'GET, HEAD');
  res.status(405).end();
  return false;
}

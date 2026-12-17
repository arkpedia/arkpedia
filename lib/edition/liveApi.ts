import type { NextApiRequest, NextApiResponse } from 'next';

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

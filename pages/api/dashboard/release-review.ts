import type { NextApiRequest, NextApiResponse } from 'next';
import { dashboardDatabase, dashboardRequest } from '@/lib/dashboard/access';
import { releaseStore } from '@/lib/release-queue/store';
import { validCommit } from '@/lib/release-queue/types';
import { releaseReviewOrigin } from '../../../scripts/deploy/staged-release.mjs';
import { REVIEW_PATH, reviewKey, signReview } from '../../../scripts/deploy/app-review-session.mjs';

function errorPage(res: NextApiResponse, status: number, title: string, detail: string) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  return res.status(status).send(`<!doctype html><html lang="en"><meta charset="utf-8"><title>${title}</title>
    <body style="font-family:system-ui,sans-serif;max-width:36rem;margin:3rem auto;padding:0 1rem;line-height:1.5">
      <h1>${title}</h1><p>${detail}</p>
    </body></html>`);
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await dashboardRequest(req, res);
  if (!session) return;
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).end(); }
  const { env } = session;
  const db = dashboardDatabase(env);
  const credential = env.ARKPEDIA_APP_RELEASE_CLOUDFLARE_TOKEN;
  if (!db || !credential || env.ARKPEDIA_DEPLOYMENT_ROLE !== 'production') {
    return errorPage(res, 404, 'Review link unavailable', 'Private build review links are only available on the production admin workspace.');
  }
  const { source, path } = req.query;
  if (!validCommit(source) || typeof path !== 'string') {
    return errorPage(res, 400, 'Invalid review link', 'The release commit or review path is missing or invalid.');
  }
  let ticket: string;
  let origin: string | null;
  try {
    const release = await releaseStore(db).read(source);
    origin = releaseReviewOrigin(release?.reviewOrigin);
    if (!release?.version || !origin || !release.paths.includes(path)) {
      return errorPage(res, 404, 'Build review expired', 'This release build or review path is no longer available. Refresh the Release Queue to open the latest build.');
    }
    ticket = await signReview(reviewKey(credential, source), origin, 'ticket', path, 60);
  } catch {
    return errorPage(res, 503, 'Review temporarily unavailable', 'Could not reach the release store to sign this review session. Try again from the Release Queue.');
  }
  const nonce = crypto.randomUUID();
  res.setHeader('Referrer-Policy', 'strict-origin');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Strict-Transport-Security', 'max-age=604800');
  res.setHeader('Content-Security-Policy', `default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action ${origin}; script-src 'nonce-${nonce}'`);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Open private build</title>
    <form method="post" action="${origin}${REVIEW_PATH}">
      <input name="ticket" type="hidden" value="${ticket}"><button>Open private build</button>
    </form><script nonce="${nonce}">document.forms[0].submit()</script></html>`);
}

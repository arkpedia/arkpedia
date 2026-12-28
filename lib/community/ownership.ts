import type { D1Database } from '@cloudflare/workers-types';
import { SERVER_IDS } from '@/lib/account-import/records';
import { readPublishedContentPageProps } from '@/lib/content/release';
import { communityOperators, type OwnershipSince } from './catalogues';

type Operator = {
  name: string;
  charIds: string[];
  rarity: number;
  ownershipSince?: OwnershipSince;
};

/** Content can add operators and correct dates between Worker deployments.
 * The raw statistics page carries the cutoffs even though its browser props
 * omit them. Releases compiled before this field use the shipped catalogue. */
export async function statisticsOperators(): Promise<Operator[]> {
  if (process.env.ARKPEDIA_WORKER === '1' || process.env.ARKPEDIA_CONTENT_TEST === '1') {
    const page = await readPublishedContentPageProps<{operators: Operator[]}>('/community/statistics').catch(() => null);
    if (page?.operators?.length && page.operators.every(op => op.ownershipSince !== undefined)) return page.operators;
  }
  return communityOperators();
}

export interface OwnershipSample { operator: string; contributors: number }

/** The same release cutoffs and region selection for one operator or the
 * whole catalogue. Both queries run in one D1 batch, so an import cannot
 * change the denominator between counting accounts and counting owners. */
export function ownershipQueries(db: D1Database, server: string, operators: Operator[]) {
  const regions = SERVER_IDS.filter(id => server === 'all' || id === server);
  // parseCommunitySnapshot stores canonical UTC ISO strings. Keep the
  // comparison indexable on community_population(server,stats,importedAt).
  const dates = JSON.stringify(operators.map(op => [op.name, ...regions.map(id =>
    op.ownershipSince ? new Date(op.ownershipSince[id]).toISOString() : null)]));
  const releases = `WITH releases AS MATERIALIZED (SELECT json_extract(value,'$[0]') operator,
    ${regions.map((id, i) => `json_extract(value,'$[${i + 1}]') ${id}`).join(',')} FROM json_each(?))`;
  const region = regions.length === 1 ? ` AND a.server='${regions[0]}'` : '';
  const cutoff = regions.length === 1 ? `r.${regions[0]}` :
    `CASE a.server ${regions.map(id => `WHEN '${id}' THEN r.${id}`).join(' ')} END`;
  // Count nonowners too, without joining every operator to every account.
  // The empty name is reserved for the existing region-wide privacy gate.
  const samples = db.prepare(`${releases}
    SELECT '' operator,count(*) contributors FROM community_account a WHERE a.stats=1${region}
    UNION ALL SELECT r.operator, ${regions.map(id => `(SELECT count(*) FROM community_account
      WHERE stats=1 AND server='${id}' AND importedAt>=r.${id})`).join('+')} FROM releases r`).bind(dates);
  const owners = (columns: string, group = false) => db.prepare(`${releases} SELECT ${columns}
    FROM releases r JOIN community_operator o ON o.operator=r.operator JOIN community_account a ON a.userId=o.userId
    WHERE a.stats=1${region} AND a.importedAt>=${cutoff}${group ? ' GROUP BY o.operator' : ''}`).bind(dates);
  return { samples, owners };
}

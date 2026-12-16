import { useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import type { ResolvedTicket } from '@/components/events/RewardDetails';
import { combinedRecommendation, rankByRecommendation, type Recommendation } from '@/lib/selectors/scoring';

type Operator = ResolvedTicket['operators'][number];
/** One face on a card: `narrow` when it still shows on a narrow card, `group` when a pool starts at it. */
export interface Face { op: Operator; narrow: boolean; group: boolean }

/** A card's row has nine places where it is wide and seven where it is narrow (the container
 *  query in styles/schedule/events.css); a larger pool gives its last place to "+N". */
const WIDE = 9;
const NARROW = 7;

/** The first faces in each pool, in the order the ticket's dialog lists them (highest score
 *  first), so a card shows the operators its list opens with. A three-operator ticket shows the
 *  same number from each of its pools, never all of the first. */
export function selectorFaces(ticket: ResolvedTicket, recommendations?: Record<string, Recommendation>) {
  const pools = ticket.pools
    ? [...ticket.pools].sort((a, b) => recommendations ? combinedRecommendation(b.operators, recommendations).total - combinedRecommendation(a.operators, recommendations).total : 0)
      .map(pool => rankByRecommendation(pool.operators, recommendations))
    : [rankByRecommendation(ticket.operators, recommendations)];
  const total = pools.reduce((sum, pool) => sum + pool.length, 0);
  const each = (places: number) => total <= places ? Infinity : Math.floor((places - 1) / pools.length);
  const wide = each(WIDE), narrow = each(NARROW);
  const faces: Face[] = pools.flatMap((pool, p) => pool.slice(0, wide).map((op, i) => ({ op, narrow: i < narrow, group: p > 0 && i === 0 })));
  return { faces, moreWide: total - faces.length, moreNarrow: total - faces.filter(face => face.narrow).length };
}

/** An operator's square portrait from the game; one that fails to load leaves its place empty. */
function Face({ face, name }: { face: Face; name: string }) {
  const [failed, setFailed] = useState(false);
  return <span className={`selector-face${face.narrow ? '' : ' selector-face-wide'}${face.group ? ' selector-face-group' : ''}`} title={name}>
    {!failed && <ContentImg src={face.op.iconPath} alt="" width={36} height={36} onError={() => setFailed(true)} />}
  </span>;
}

/** Who a selector can pick, at a glance: the faces and how many more the dialog lists. Inside
 *  the card's button, so spans only; the names reach a screen reader as the card's description. */
export default function SelectorFaces({ faces, moreWide, moreNarrow, names, more }: ReturnType<typeof selectorFaces> & { names: (op: Operator) => string; more: (count: number) => string }) {
  return <span className="selector-faces">
    {faces.map(face => <Face key={face.op.name} face={face} name={names(face.op)} />)}
    {moreWide > 0 && <span className="selector-face selector-face-more selector-face-wide" aria-hidden="true">{more(moreWide)}</span>}
    {moreNarrow > 0 && <span className="selector-face selector-face-more selector-face-narrow" aria-hidden="true">{more(moreNarrow)}</span>}
  </span>;
}

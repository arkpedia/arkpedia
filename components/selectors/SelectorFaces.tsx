import { useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import type { ResolvedTicket } from '@/components/events/RewardDetails';
import { andList } from '@/components/selectors/SelectorPersonalization';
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

/** An operator's square portrait from the game; one that fails to load leaves its place empty.
 *  Hidden from a screen reader, which hears the names line instead (once, not twice). */
function Face({ face, name }: { face: Face; name: string }) {
  const [failed, setFailed] = useState(false);
  return <span className={`selector-face${face.narrow ? '' : ' selector-face-wide'}${face.group ? ' selector-face-group' : ''}`} title={name} aria-hidden="true">
    {!failed && <ContentImg src={face.op.iconPath} alt="" width={36} height={36} onError={() => setFailed(true)} />}
  </span>;
}

/** The names of the faces on show: an "and" list when they are the whole pool, a plain one
 *  when "+N" more follow, so the last name shown does not read as the last there is. */
function namesList(lang: string, names: string[], complete: boolean) {
  if (complete) return andList(lang, names);
  try { return new Intl.ListFormat(lang, { type: 'unit', style: 'short' }).format(names); } catch { return names.join(', '); }
}

/** Who a selector can pick, at a glance: the faces and how many more the dialog lists. Inside
 *  the card's button, so spans only. The names of the faces on show at the card's width are a
 *  line of text after them: hidden where a pointer can hover a face for its name, shown on a
 *  touch screen, which has no hover; a screen reader hears them as the card's description. */
export default function SelectorFaces({ faces, moreWide, moreNarrow, names, more, lang }: ReturnType<typeof selectorFaces> & { names: (op: Operator) => string; more: (count: number) => string; lang: string }) {
  return <span className="selector-faces">
    <span className="selector-face-row">
      {faces.map(face => <Face key={face.op.name} face={face} name={names(face.op)} />)}
      {moreWide > 0 && <span className="selector-face selector-face-more selector-face-wide" aria-hidden="true">{more(moreWide)}</span>}
      {moreNarrow > 0 && <span className="selector-face selector-face-more selector-face-narrow" aria-hidden="true">{more(moreNarrow)}</span>}
    </span>
    <span className="selector-face-names selector-face-names-wide">{namesList(lang, faces.map(face => names(face.op)), moreWide === 0)}</span>
    <span className="selector-face-names selector-face-names-narrow">{namesList(lang, faces.filter(face => face.narrow).map(face => names(face.op)), moreNarrow === 0)}</span>
  </span>;
}

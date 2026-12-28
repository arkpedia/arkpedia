import Image from '@/components/content/ContentImage';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { SITE_SEARCH_KIND_LABEL, siteSearchIcon, siteSearchLabel, siteSearchOffSite, siteSearchSub, type SiteSearchEntry, type SiteSearchKind } from '@/lib/search/siteSearch';

/** A row with no picture shows its kind's two letters in the picture's place. Decoration: the
 *  kind is written out at the row's end. */
const MONOGRAM: Record<SiteSearchKind, string> = {
  page: 'PG', operator: 'OP', artist: 'AR', 'voice-actor': 'VA', event: 'EV', content: 'ST', stage: 'ST', enemy: 'EN',
  album: 'AL', song: 'SG', creator: 'YT', video: 'YT', streamer: 'TW', stream: 'TW',
};

/**
 * One site search result: its art, its name with a second line under it, and what kind
 * of thing it is. The nav's suggestion list and the /search page draw the same row. A
 * YouTube or Twitch row opens in a new tab, and its kind carries the ↗ the community page's
 * links out carry.
 */
export default function SiteSearchRow({ entry }: { entry: SiteSearchEntry }) {
  const art = entry.kind === 'operator'
    ? entry.icon ?? getOperatorIconPath({ name: entry.title, rarity: entry.rarity ?? null, portraitPending: entry.portraitPending })
    : siteSearchIcon(entry);
  return (
    <>
      {art
        ? <Image className="site-search-art" src={art} alt="" width={32} height={32} />
        : <span className="site-search-art site-search-art-blank" aria-hidden="true">{MONOGRAM[entry.kind]}</span>}
      <span className="site-search-text">
        <span className="site-search-title" lang={entry.official?.lang}>{siteSearchLabel(entry)}</span>
        {siteSearchSub(entry) && <span className="site-search-sub">{siteSearchSub(entry)}</span>}
      </span>
      <span className="site-search-kind">{SITE_SEARCH_KIND_LABEL[entry.kind]}{siteSearchOffSite(entry) && '\u00a0↗'}</span>
    </>
  );
}

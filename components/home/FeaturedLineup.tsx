import Image from '@/components/content/ContentImage';
import dynamic from 'next/dynamic';
import { useCallback, useState, type CSSProperties } from 'react';
import type { OperatorPreviewItem } from '@/components/operators/OperatorPreviewModal';
import { getBannerLineup, isLineupPending, lineupPendingNote, TILE_LINEUP_MAX, type BannerOperator } from '@/lib/gacha/bannerLineup';
import { GachaBannerWithWindow } from '@/lib/home/frontPageContent';
import type { FeaturedPortrait } from '@/lib/home/featuredPortraits';
import { getClassIconPath } from '@/lib/operators/classBranchIcons';
import { useClassWord } from '@/components/operators/classStrings';
import OperatorGameIcon from '@/components/operators/OperatorGameIcon';
import Rarity from '@/components/ui/Rarity';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { HOME_TEXT } from './strings';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';

const OperatorPreviewModal = dynamic(() => import('@/components/operators/OperatorPreviewModal'), { ssr: false });

const NO_PORTRAITS: Record<string, FeaturedPortrait> = {};

// Icon paths follow the same "<Name> - Base.webp" naming convention as
// lib/gacha/gachaIconPools.ts's own folder scan -- banner six_stars/
// five_stars/four_stars are always that exact rarity, so the path can
// be built directly without needing a server-only icon-pool read here.
function iconPathFor(name: string, rarity: 6 | 5 | 4): string {
  const folder = rarity === 6 ? 'six-star-icons' : rarity === 5 ? 'five-star-icons' : 'four-star-icons';
  return `/${folder}/${name} - Base.webp`;
}

/** A name whose longest words may break, with a hyphen, where their two parts meet
 *  ("Lightning-bearer"): a narrow tile has no room for fifteen letters. */
const breakable = (name: string) => name.replace(/(?<=\p{L}{5})(?=(?:bearer|bringer|digmatic)\b)/gu, '\u00AD');

/** Each operator's place in a lineup of `count`, as how many share its row when a row holds at
 *  most `max`: 10 at 6 is two rows of five, 5 at 3 a row of three and one of two. */
function rowShares(count: number, max: number): number[] {
  const rows = Math.ceil(count / max);
  return Array.from({ length: rows }, (_, row) => Math.ceil((count - row) / rows)).flatMap(share => Array<number>(share).fill(share));
}

/** How many of `count` tiles a narrow panel puts in a row at most. */
const narrowMax = (count: number) => count <= 6 && count !== 4 ? 3 : 4;

/** A lineup as portrait tiles that fill the box they are given, however many there are: each
 *  rarity has rows of its own, the highest first and taller than the rest, and each row's tiles
 *  share its width. Four or fewer stand side by side instead, the highest rarity wider: a row of
 *  one would be all forehead. Past TILE_LINEUP_MAX they are plain square icons, all in one run. */
function OperatorTiles({ operators, portraits, onSelect }: { operators: BannerOperator[]; portraits: Record<string, FeaturedPortrait>; onSelect: (operator: BannerOperator) => void }) {
  const officialNames = useOfficialRecordNames();
  const classWord = useClassWord();
  const t = useSiteText(HOME_TEXT);
  const count = operators.length;
  const icons = count > TILE_LINEUP_MAX;
  const tile = (op: BannerOperator, wide: number, narrow: number) => {
    const name = officialNames.operatorName(op.name);
    const portrait = icons ? undefined : portraits[op.name];
    const classIcon = getClassIconPath(portrait?.className);
    const src = portrait?.src ?? iconPathFor(op.name, op.rarity);
    const square = !icons && !portrait?.src;
    return <button type="button" key={`${op.rarity}-${op.name}`} onClick={() => onSelect(op)} className={`front-featured-op btn-bare tier-${op.rarity}`}
      style={{ '--row': wide, '--row-narrow': narrow } as CSSProperties}
      title={name} aria-label={t('featured.view', { operator: name })} aria-haspopup="dialog">
      <span className="front-featured-op-art" data-square={square ? '' : undefined}>
        {/* A square icon is never stretched to the tall tile: it is drawn whole, over a soft copy of itself. */}
        {square && <Image className="front-featured-op-fill" src={src} alt="" width={180} height={180} />}
        <Image src={src} alt="" width={180} height={square || icons ? 180 : 360} />
        {portrait && classIcon && <span className="roster-class-mark front-featured-mark" aria-hidden="true">
          <OperatorGameIcon src={classIcon} label={classWord(portrait.className)} size={18} />
          <span className="roster-class-mark-label">{classWord(portrait.className)}</span>
        </span>}
      </span>
      {!icons && <span className="front-featured-op-plate">
        <span className="front-featured-op-name">{breakable(name)}</span>
        <Rarity n={op.rarity} className="front-featured-op-rarity" />
      </span>}
    </button>;
  };
  const groups = icons ? [operators] : ([6, 5, 4] as const).map(rarity => operators.filter(op => op.rarity === rarity)).filter(group => group.length);
  return <div className="front-featured-ops" data-icons={icons ? '' : undefined} data-rows={count > 6 ? '' : undefined} data-short={count <= 4 ? '' : undefined}>
    {groups.map((group, i) => {
      const wide = rowShares(group.length, icons ? 9 : 6), narrow = rowShares(group.length, icons ? 6 : narrowMax(group.length));
      const rows = (shares: number[]) => shares.reduce((sum, share) => sum + 1 / share, 0);
      return <div key={group[0].rarity} className="front-featured-rarity"
        style={{ '--rows': rows(wide), '--rows-narrow': rows(narrow), '--count': group.length, '--big': i === 0 ? 1.5 : 1 } as CSSProperties}>
        {group.map((op, at) => tile(op, wide[at], narrow[at]))}
      </div>;
    })}
  </div>;
}

/** What a banner puts under its name: its lineup, or the note that stands in for one. */
type Lineup = { note: string } | { note: null; featured: BannerOperator[]; returning: BannerOperator[] };

/** The rate-up operators of the banner the Gacha Banners panel shows, under its name.
 *  `banners`: every banner the reader can pick there. Their lineups run from a note to a dozen
 *  operators, so this has one height for all of them and each fills it: a pick never moves the
 *  panels below. Required, so no caller can forget it.
 *  `portraits`: the featured operators' portraits and classes (lib/home/featuredPortraits.ts). */
export default function FeaturedLineup({ banner, banners, portraits = NO_PORTRAITS }: { banner: GachaBannerWithWindow; banners: GachaBannerWithWindow[]; portraits?: Record<string, FeaturedPortrait> }) {
  const t = useSiteText(HOME_TEXT);
  const [preview, setPreview] = useState<OperatorPreviewItem | null>(null);
  const closePreview = useCallback(() => setPreview(null), []);
  const openPreview = (operator: BannerOperator) => setPreview({ ...operator, icon: iconPathFor(operator.name, operator.rarity) });

  /* The two fixed notes are the layer's. A lineup an official CN announcement names is listed
     as lineupPendingNote writes it: the operators' names, which no language replaces yet. */
  const pendingNote = (pending: GachaBannerWithWindow) => pending.globalLineupPending ? t('featured.awaitingGlobal')
    : pending.announcedLineup ? lineupPendingNote(pending) : t('featured.pending');

  const lineupOf = (of: GachaBannerWithWindow): Lineup => {
    // A banner out before its lineup is known says so, rather than "none listed".
    if (isLineupPending(of)) return { note: pendingNote(of) };
    const { featured, returning } = getBannerLineup(of);
    return featured.length ? { note: null, featured, returning } : { note: t('featured.none') };
  };
  const lineup = lineupOf(banner);
  const lineups = banners.map(lineupOf);
  const listed = lineups.some(of => of.note === null);

  return (
    <div role="group" aria-label={t('featured.title')} className="front-featured-lineup" data-listed={listed ? '' : undefined} data-returning={lineups.some(of => of.note === null && of.returning.length) ? '' : undefined}>
      {lineup.note !== null ? <p className={`hint${listed ? ' front-featured-note' : ''}`}>{lineup.note}</p> : <>
        <OperatorTiles operators={lineup.featured} portraits={portraits} onSelect={openPreview} />
        {lineup.returning.length > 0 && <div className="front-returning-ops">
          <h3>{t('featured.returning')}</h3>
          <p className="hint front-returning-note">{t('featured.returningNote')}</p>
          <OperatorTiles operators={lineup.returning} portraits={portraits} onSelect={openPreview} />
        </div>}
      </>}
      {preview && <OperatorPreviewModal key={preview.name} item={preview} onClose={closePreview} />}
    </div>
  );
}

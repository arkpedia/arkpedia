import { memo, useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import { useListImage } from '@/components/content/ListThumbnail';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import GameSweep from '@/components/ui/GameSweep';
import { useHeightFloor } from '@/components/ui/useHeightFloor';
import {
  ARKNIGHTS_OPERATOR_KINDS, ENDFIELD_RARITIES, gameFromKinds, kindGame,
  OPERATOR_KINDS, TIER_GAMES, TIER_KINDS, TIER_RARITIES, type TierGame, type TierItem, type TierKind,
} from '@/lib/tier-list/catalogue';
import { ZOOM } from '@/lib/tier-list/state';
import { useTierListStrings } from '@/lib/tier-list/useMakerStrings';
import { isModeMark, isSvgMark, isWideTile, tileImage } from './tierTile';
import { useOfficialRecordNames, type OfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import type { Edition } from '@/lib/edition/editions';
import styles from './TierList.module.css';

/*
 * The parts the makers share (the Tier List maker and the chart maker): the tile, the
 * checkboxes that choose the pool, the tile controls, and the pool itself.
 */

/** A tile's name, plate and sub-line in the reader's language (display only; the id stays). The
 *  page's tile and the saved image (TierListShareImage) both draw from it. */
export function officialTileText(item: TierItem, names: OfficialRecordNames): Pick<TierItem, 'name' | 'label' | 'sub'> {
  if (item.kind === 'archetypes') {
    const label = names.branchName(item.label);
    return { name: label, label, sub: item.sub };
  }
  if (item.kind === 'events') {
    const label = names.eventName(item.label);
    return { name: label, label, sub: item.sub };
  }
  if (!ARKNIGHTS_OPERATOR_KINDS.has(item.kind)) return item;
  const operator = names.operatorName(item.operator);
  const sub = item.kind === 'skins' && item.sub ? names.outfitByName(item.operator, item.sub) ?? item.sub : item.sub;
  const rest = item.name.startsWith(`${item.operator} - `) ? item.name.slice(item.operator.length + 3) : null;
  const name = rest === null ? names.operatorName(item.name) : `${operator} - ${item.kind === 'skins' ? sub : rest}`;
  return { name, label: item.label === item.operator ? operator : item.label, sub };
}

export const Tile = memo(function Tile({ item: record, mark, markOrder, landed, style, verdicts, deferImage }: { item: TierItem; mark?: 'right' | 'wrong'; /** Its place on the board, which times its quiz mark's arrival. */ markOrder?: number; /** Just dropped here by the reader (useLanded): 'a' or 'b', a new letter per drop. */ landed?: 'a' | 'b'; style?: CSSProperties; deferImage?: boolean; /** What a quiz's marks are called: "right tier", "wrong cell". */ verdicts?: { right: string; wrong: string } }) {
  const names = useOfficialRecordNames(), T = useTierListStrings();
  const item = { ...record, ...officialTileText(record, names) };
  // A tier list's marks unless the maker names its own (a chart's cells).
  const said = verdicts ?? { right: T.quizRight, wrong: T.quizWrong };
  const name = mark ? T.tileMarked(item.name, said[mark]) : item.name;
  const wide = isWideTile(item);
  const { ready, ref } = useListImage(!deferImage);
  return (
    <button type="button"
      ref={ref}
      data-waiting={!ready || undefined}
      className={`btn-bare ${styles.tile}`}
      data-item={item.id}
      data-kind={item.kind}
      data-wide={wide ? '' : undefined}
      data-mode-mark={isModeMark(item) ? '' : undefined}
      data-svg-mark={isSvgMark(item) ? '' : undefined}
      data-mark={mark}
      data-landed={landed}
      aria-haspopup="dialog"
      aria-label={name}
      title={item.name}
      style={mark && markOrder !== undefined ? { ...style, '--mark-i': markOrder } as CSSProperties : style}
    >
      <ContentImg src={tileImage(item)} alt="" width={wide ? 114 : 64} height={64} draggable={false} />
      <span className={styles.plate} aria-hidden="true"><span>{item.label}</span>{item.sub && <span>{item.sub}</span>}</span>
    </button>
  );
});

/**
 * The tiles the reader has just dropped on the board, so they settle in where they went
 * (styles/core/motion.css) and the eye finds them in a crowded row. `land(ids)` from the drop;
 * `of(id)` is the mark to give a tile, which alternates per drop so a tile dropped twice in a
 * row settles again without being remounted (it is a button, and would lose focus). The mark
 * comes off once it has played, so a saved or shared board, and the pool, never animate.
 */
export function useLanded() {
  const [landed, setLanded] = useState<{ ids: readonly string[]; flip: 'a' | 'b' } | null>(null);
  useEffect(() => {
    if (!landed) return;
    const timer = setTimeout(() => setLanded(null), 400);
    return () => clearTimeout(timer);
  }, [landed]);
  const land = useCallback((ids: readonly string[]) => setLanded(current => ({ ids, flip: current?.flip === 'a' ? 'b' : 'a' })), []);
  return { land, of: (id: string) => (landed?.ids.includes(id) ? landed.flip : undefined) };
}

/** Arkpedia Endfield's makers are Endfield's alone; Arkpedia's rank either game.
 *  Active game state shared by TierListMaker and ChartMaker: follows saved/shared kinds silently
 *  on load, and triggers the tactical sweep overlay only on explicit user game switches. */
export function useMakerGame(
  edition: Edition,
  kinds: readonly TierKind[],
  onGameChange: ((game: TierGame) => void) | undefined,
  onSwitch: (next: TierGame) => void,
) {
  const [chosen, setGame] = useState<TierGame>(() => gameFromKinds(kinds));
  const game = edition === 'endfield' ? 'endfield' : chosen;
  const [sweep, setSweep] = useState<{ game: TierGame; seq: number } | null>(null);

  useEffect(() => {
    if (edition === 'endfield' || !kinds.length) return;
    const onlyEndfield = kinds.every((k) => kindGame(k) === 'endfield');
    const onlyArknights = kinds.every((k) => kindGame(k) === 'arknights');
    if (onlyEndfield && game !== 'endfield') setGame('endfield');
    else if (onlyArknights && game !== 'arknights') setGame('arknights');
  }, [edition, kinds, game]);

  useEffect(() => { onGameChange?.(game); }, [game, onGameChange]);

  const switchGame = useCallback((next: TierGame) => {
    if (next === game) return;
    setGame(next);
    onSwitch(next);
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!reduced) setSweep((current) => ({ game: next, seq: (current?.seq ?? 0) + 1 }));
  }, [game, onSwitch]);

  const clearSweep = useCallback(() => setSweep(null), []);
  return { game, sweep, switchGame, clearSweep };
}

/** Tactical ~900ms full-viewport sweep played only on explicit Arknights <-> Endfield switch.
 *  Pointer-transparent, aria-hidden, GPU-composited (transform + opacity in motion.css), and
 *  automatically cleared after animation ends or under prefers-reduced-motion. */
export function GameSwitchOverlay({ game, seq, onDone }: { game: TierGame; seq: number; onDone: () => void }) {
  const T = useTierListStrings();
  useEffect(() => {
    const timer = window.setTimeout(onDone, 1050);
    return () => window.clearTimeout(timer);
  }, [seq, onDone]);
  return <GameSweep key={seq} game={game} stamp={T.gameSweep[game]} accent={game === 'endfield' ? 'endfield' : 'page'} onAnimationEnd={onDone} />;
}

/** What goes in the pool: a game switcher (Arknights / Endfield), then the operator categories,
 *  the rarities that narrow them, and the categories with no rarity. */
export function KindFilters({ edition, game, rarities, kinds, onGame, onRarity, onKind }: { edition: Edition; game: TierGame; rarities: readonly number[]; kinds: readonly TierKind[]; onGame: (game: TierGame) => void; onRarity: (rarity: number, on: boolean) => void; onKind: (kind: TierKind, on: boolean) => void }) {
  const T = useTierListStrings();
  const gameKinds = TIER_KINDS.filter((kind) => kindGame(kind) === game);
  const operatorKinds = gameKinds.filter((kind) => OPERATOR_KINDS.has(kind));
  const otherKinds = gameKinds.filter((kind) => !OPERATOR_KINDS.has(kind));
  // Under the game row, where there is one.
  const divider = edition === 'arknights' ? styles.setupDivider : '';
  const rarityOptions = game === 'endfield' ? ENDFIELD_RARITIES : TIER_RARITIES;

  return (
    <section className="op-section" aria-labelledby="tier-setup">
      <h2 id="tier-setup">{T.setupHeading}</h2>
      <div className={`panel ${styles.setup}`}>
        {edition === 'arknights' && <><span className={`label-tag ${styles.setupGameLabel}`} id="tier-game">{T.gameGroup}</span>
        <div className={styles.setupGame}>
          <SegmentedControl label={T.gameGroup} value={game} onChange={onGame} options={TIER_GAMES.map((g) => ({ value: g, label: T.games[g] }))} />
        </div></>}

        <span className={`label-tag ${divider}`} id="tier-operator-kinds">{T.operatorGroup}</span>
        <div className={`${styles.checks} ${divider}`} role="group" aria-labelledby="tier-operator-kinds">
          {operatorKinds.map((kind) => (
            <label key={kind} className="check">
              <input type="checkbox" aria-label={T.kindNames[kind]} checked={kinds.includes(kind)} onChange={(event) => onKind(kind, event.target.checked)} />
              {T.kinds[kind]}
            </label>
          ))}
        </div>

        <span className="label-tag" id="tier-rarity">{T.rarityGroup}</span>
        <div className={styles.checks} role="group" aria-labelledby="tier-rarity">
          {rarityOptions.map((rarity) => (
            <label key={rarity} className="check">
              <input type="checkbox" aria-label={T.rarityName(rarity)} checked={rarities.includes(rarity)} onChange={(event) => onRarity(rarity, event.target.checked)} />
              {T.rarity(rarity)}
            </label>
          ))}
        </div>

        <span className={`label-tag ${styles.setupDivider}`} id="tier-other-kinds">{T.otherGroup}</span>
        <div className={`${styles.checks} ${styles.setupDivider}`} role="group" aria-labelledby="tier-other-kinds">
          {otherKinds.map((kind) => (
            <label key={kind} className="check">
              <input type="checkbox" aria-label={T.kindNames[kind]} checked={kinds.includes(kind)} onChange={(event) => onKind(kind, event.target.checked)} />
              {T.kinds[kind]}
            </label>
          ))}
        </div>
      </div>
    </section>
  );
}

/** How the tiles are drawn: their name plates and their zoom. */
export function TileControls({ names, zoom, onNames, onZoom }: { names: boolean; zoom: number; onNames: (on: boolean) => void; onZoom: (zoom: number) => void }) {
  const T = useTierListStrings();
  return <>
    <label className="check">
      <input type="checkbox" checked={names} onChange={(event) => onNames(event.target.checked)} />
      {T.names}
    </label>
    <div className={styles.zoom} role="group" aria-label={T.zoomGroup}>
      <svg className={styles.zoomIcon} viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.4" /><path d="M10.4 10.4L14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>
      <button type="button" className="ghost btn-icon" aria-label={T.zoomOut} title={zoom <= ZOOM.min ? T.zoomSmallest : T.zoomOut} disabled={zoom <= ZOOM.min} onClick={() => onZoom(zoom - ZOOM.step)}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3.5 8h9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
      </button>
      <output className={styles.zoomValue} aria-label={T.zoomName(zoom)}>{T.zoomValue(zoom)}</output>
      <button type="button" className="ghost btn-icon" aria-label={T.zoomIn} title={zoom >= ZOOM.max ? T.zoomLargest : T.zoomIn} disabled={zoom >= ZOOM.max} onClick={() => onZoom(zoom + ZOOM.step)}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3.5 8h9M8 3.5v9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
      </button>
    </div>
  </>;
}

/** The floating pool's place on a wide screen: null until the reader moves it (CSS parks it
 *  in the bottom right corner), then a corner kept inside the window. */
function usePoolPlace() {
  const box = useRef<HTMLElement>(null);
  const [place, setPlace] = useState<{ x: number; y: number } | null>(null);
  const clamp = useCallback((x: number, y: number) => {
    const size = box.current?.getBoundingClientRect();
    const w = size?.width ?? 0, h = Math.min(size?.height ?? 0, 48);
    // Never under the site's bar, which is fixed above everything: the head would be out of reach.
    const bar = Math.max(0, document.querySelector('.site-nav')?.getBoundingClientRect().bottom ?? 0);
    return { x: Math.max(0, Math.min(window.innerWidth - w, x)), y: Math.max(bar, Math.min(window.innerHeight - h, y)) };
  }, []);
  useEffect(() => {
    const again = () => setPlace((current) => (current ? clamp(current.x, current.y) : current));
    window.addEventListener('resize', again);
    return () => window.removeEventListener('resize', again);
  }, [clamp]);
  const grab = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('button, input, a') || !box.current) return;
    const rect = box.current.getBoundingClientRect();
    const dx = event.clientX - rect.left, dy = event.clientY - rect.top;
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const move = (next: PointerEvent) => setPlace(clamp(next.clientX - dx, next.clientY - dy));
    const done = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', done); handle.removeEventListener('pointercancel', done); };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', done);
    handle.addEventListener('pointercancel', done);
  }, [clamp]);
  return { box, place, grab };
}

/**
 * The pool: pinned under the board, or detached into a window that floats over
 * the page, a sheet at the bottom of a phone. It must be rendered inside the maker's root,
 * where the drag hook listens. Detaching takes it out of the page under a reader who is at
 * the page's end, so its dock keeps their place.
 */
export function PoolWindow({ items, query, onQuery, detached, onDetached, empty, floorKey, hint: ownHint }: { items: readonly TierItem[]; query: string; onQuery: (query: string) => void; detached: boolean; onDetached: (detached: boolean) => void; empty: string; floorKey: string; hint?: string }) {
  const dock = useHeightFloor(floorKey);
  const poolPlace = usePoolPlace();
  const T = useTierListStrings(), hint = ownHint ?? T.hint;
  const poolStyle = detached && poolPlace.place ? ({ '--pool-x': `${poolPlace.place.x}px`, '--pool-y': `${poolPlace.place.y}px` } as CSSProperties) : undefined;
  const hasWide = items.some(isWideTile);
  return (
    <div ref={dock.ref}>
      <section ref={poolPlace.box} className={`${detached ? 'panel ' : 'op-section '}${styles.pool}`} data-pool-window="" data-detached={detached ? '' : undefined} data-moved={detached && poolPlace.place ? '' : undefined} style={poolStyle} aria-labelledby="tier-pool">
        <div className={styles.poolHead} onPointerDown={detached ? poolPlace.grab : undefined} title={detached ? T.movePool : undefined}>
          <h2 id="tier-pool" className={detached ? 'section-title' : undefined}>{T.poolHeading}</h2>
          <span className="hint" role="status">{T.poolCount(items.length)}</span>
          <SearchInput className={styles.search} label={T.searchLabel} placeholder={T.searchPlaceholder} value={query} onChange={onQuery} />
          <button type="button" className={`ghost ${styles.pin}`} title={detached ? T.pinPoolHint : T.detachPoolHint} onClick={() => onDetached(!detached)}>
            {detached ? T.pinPool : T.detachPool}
          </button>
        </div>
        <p className={`hint ${styles.status}`}>{hint}</p>
        <div className={styles.poolItems} data-pool-list="" data-has-wide={hasWide ? '' : undefined} role="group" aria-label={T.poolHeading}>
          {/* Six rows of six fill the default floating tool. The docked chart pool starts below the board. */}
          {items.length ? items.map((item, index) => <Tile key={item.id} item={item} deferImage={!detached || index >= 36} />) : <p className={`hint ${styles.poolEmpty}`}>{empty}</p>}
        </div>
      </section>
      {dock.spacer}
    </div>
  );
}

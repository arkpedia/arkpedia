import NumberInput from '@/components/ui/NumberInput';
import PageMeta from '@/components/layout/PageMeta';
import { withContentPage } from '@/lib/content/server';
import GameLinks, { GamesEyebrow } from '@/components/minigames/GameLinks';
import PageHeader from '@/components/ui/PageHeader';
import SegmentedControl from '@/components/ui/SegmentedControl';
import SearchInput from '@/components/ui/SearchInput';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import { useHeightFloor } from '@/components/ui/useHeightFloor';
import { GetStaticProps } from 'next';
import Image from '@/components/content/ContentImage';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { getAllOperators } from '@/lib/operators/operators';
import { isOperatorReleased, operatorRelease } from '@/lib/operators/operatorAvailability';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { getAllSkins } from '@/lib/skins/skins';
import { GuesserOperator } from '@/lib/operators/operatorTypes';
import { toGuesserOperator } from '@/lib/guesser/guesserPageData';
import { matchesSearch, searchRelevance } from '@/lib/search/searchNormalize';
import { buildHintPool, pickRandomOperator, shuffle, NOT_AVAILABLE, GuesserSkin } from '@/lib/guesser/guesserLogic';
import { Hint, ALL_HINT_TYPES, HINT_GROUPS, HintType, ThemedLevel, THEMED_MODES } from '@/lib/guesser/guesserTypes';
import { useSiteText, type SiteText } from '@/lib/i18n/useSiteText';
import { GAMES_TEXT } from '@/components/minigames/strings';

import styles from '@/styles/games/guesser.module.css';
import { operatorHref } from '@/lib/operators/operatorHref';

interface Props {
  operators: GuesserOperator[];
  skins: GuesserSkin[];
}


type GameStatus = 'notStarted' | 'playing' | 'won' | 'lost' | 'gaveUp';

const NO_REPEAT_ROUNDS = 50;

export default function GuesserPage({ operators, skins }: Props) {
  const text = useSiteText(GAMES_TEXT);
  const [mountedAt] = useState(() => Date.now());
  const realOperators = useMemo(
    () =>
      // The reader's clock: the answer pool is only used once a round starts, after hydration.
      operators.filter((operator) => operatorRelease(operator) !== null && isOperatorReleased(operator, mountedAt)),
    [operators, mountedAt]
  );

  const [recentNames, setRecentNames] = useState<string[]>([]);

  function recordRecentOperator(name: string) {
    setRecentNames((current) => [...current, name].slice(-NO_REPEAT_ROUNDS));
  }

  const [hintOrder, setHintOrder] = useState<HintType[]>(
    () => ALL_HINT_TYPES.map((h) => h.type)
  );
  const [hintMode, setHintMode] = useState<'randomized' | 'ordered' | 'themed'>('randomized');
  const [themedLevel, setThemedLevel] = useState<ThemedLevel | null>(null);
  const [target, setTarget] = useState<GuesserOperator | null>(null);
  const [hintPool, setHintPool] = useState<Hint[]>([]);
  const [revealedCount, setRevealedCount] = useState(1);
  const [wrongGuesses, setWrongGuesses] = useState<string[]>([]);
  const [status, setStatus] = useState<GameStatus>('notStarted');
  const [input, setInput] = useState('');
  const [maxGuesses, setMaxGuesses] = useState(10);
  const [hintsPerGuess, setHintsPerGuess] = useState(1);
  // Vasebreaker: only the first hint auto-reveals; the rest stay hidden
  // until tapped individually (any order), free of cost, never
  // auto-advancing on a wrong guess. Not available in Themed mode,
  // which already reveals its whole curated set at once. Kept as a
  // separate index set rather than reusing revealedCount, since normal
  // mode's reveal is always a contiguous prefix but Vasebreaker's can
  // be revealed out of order.
  const [vasebreakerMode, setVasebreakerMode] = useState(false);
  const [vasebreakerRevealOrder, setVasebreakerRevealOrder] = useState<number[]>([]);
  const answerFieldRef = useRef<HTMLElement>(null);
  const roundRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const zoomRef = useRef<HTMLDialogElement>(null);
  /* "Customize hints" is controlled rather than a bare <details>, so closing it is a
     React render: the height floor below only sees what React renders, and a native
     toggle would shorten the page with nothing watching. */
  const [customizeOpen, setCustomizeOpen] = useState(false);
  /* Closing the hint list takes ~470px (1440) / ~800px (390) off the page; a reader
     who closes it from below would be clamped up the screen. The floor holds the
     place and hands the space back as they scroll up. Per hint mode, because a mode
     change swaps the whole section. */
  const configurationFloor = useHeightFloor(hintMode);
  const [zoomedHintImage, setZoomedHintImage] = useState<{ src: string; type: HintType } | null>(null);

  useEffect(() => {
    const dialog = zoomRef.current;
    if (zoomedHintImage && !dialog?.open) dialog?.showModal();
    if (!zoomedHintImage && dialog?.open) dialog.close();
  }, [zoomedHintImage]);

  useEffect(() => {
    if (status !== 'playing') return;
    if (window.matchMedia('(min-width: 801px)').matches) inputRef.current?.focus({ preventScroll: true });
    roundRef.current?.scrollIntoView({ block: 'start' });
  }, [status, target]);

  function toggleHintType(type: HintType) {
    if (hintMode === 'randomized') {
      // Randomized: each hint toggles independently, no order to
      // preserve or truncate -- clicking one shouldn't affect any
      // other hint's selected state.
      setHintOrder((current) =>
        current.includes(type) ? current.filter((t) => t !== type) : [...current, type]
      );
      return;
    }
    setHintOrder((current) => {
      const idx = current.indexOf(type);
      if (idx === -1) {
        // Not yet selected -- clicking adds it as the next hint in order.
        return [...current, type];
      }
      // Already selected -- clicking it again pulls the order back down
      // to end here, dropping everything that was ordered after it.
      return current.slice(0, idx + 1);
    });
  }

  function selectAllHints() {
    setHintOrder(ALL_HINT_TYPES.map((h) => h.type));
  }

  function deselectAllHints() {
    setHintOrder([]);
  }

  const selectedThemedMode = useMemo(() => THEMED_MODES.find((m) => m.level === themedLevel) || null, [themedLevel]);

  const enabledTypes = useMemo(() => {
    if (hintMode === 'themed') {
      return new Set(selectedThemedMode ? selectedThemedMode.hints.map((h) => h.type) : []);
    }
    return new Set(hintOrder);
  }, [hintMode, hintOrder, selectedThemedMode]);

  const eligibleOperators = useMemo(() => {
    if (hintMode === 'themed') {
      if (!selectedThemedMode) return [];
      // Every themed category must have a real hint for this operator.
      return realOperators.filter((op) => {
        const pool = buildHintPool(op, enabledTypes, skins);
        return selectedThemedMode.hints.every((h) => pool.some((hint) => hint.type === h.type && hint.value !== NOT_AVAILABLE));
      });
    }
    return realOperators.filter((op) => buildHintPool(op, enabledTypes, skins).length > 0);
  }, [realOperators, enabledTypes, skins, hintMode, selectedThemedMode]);

  const pickableOperators = useMemo(() => {
    const recentSet = new Set(recentNames);
    const notRecent = eligibleOperators.filter((op) => !recentSet.has(op.name));
    // Fall back to the full eligible set if excluding recent ones would
    // leave nothing to pick from -- otherwise very restrictive hint
    // settings could deadlock the game entirely.
    return notRecent.length > 0 ? notRecent : eligibleOperators;
  }, [eligibleOperators, recentNames]);

  function startRound() {
    if (pickableOperators.length === 0) return;
    const next = pickRandomOperator(pickableOperators);
    const pool = buildHintPool(next, enabledTypes, skins);
    let orderedPool: Hint[];
    if (hintMode === 'themed') {
      // Cap any type marked takeAll:false down to a single instance
      // (e.g. Hard's skin/talent/base-skill names), so a multi-skin
      // operator doesn't flood the themed set with every skin name --
      // the mode calls for exactly one of each listed type.
      const takeOneTypes = new Set((selectedThemedMode?.hints || []).filter((h) => !h.takeAll).map((h) => h.type));
      const seenOnce = new Set<HintType>();
      const filtered = pool.filter((hint) => {
        if (!takeOneTypes.has(hint.type)) return true;
        if (seenOnce.has(hint.type)) return false;
        seenOnce.add(hint.type);
        return true;
      });
      // buildHintPool returns its results pre-shuffled, so without this
      // the themed set would show in random order instead of the order
      // the theme itself lists its hints in.
      const themeOrder = (selectedThemedMode?.hints || []).map((h) => h.type);
      orderedPool = filtered.sort((a, b) => themeOrder.indexOf(a.type) - themeOrder.indexOf(b.type));
    } else if (hintMode === 'ordered') {
      orderedPool = [...pool].sort((a, b) => hintOrder.indexOf(a.type) - hintOrder.indexOf(b.type));
    } else {
      orderedPool = shuffle(pool);
    }
    setTarget(next);
    setHintPool(orderedPool);
    // Themed shows its whole curated set at once, not progressively.
    // Vasebreaker always starts at exactly 1 -- hintsPerGuess doesn't apply in that mode.
    setRevealedCount(
      hintMode === 'themed' ? orderedPool.length : vasebreakerMode ? Math.min(1, orderedPool.length) : Math.min(hintsPerGuess, orderedPool.length)
    );
    setVasebreakerRevealOrder(vasebreakerMode && orderedPool.length > 0 ? [0] : []);
    setWrongGuesses([]);
    setStatus('playing');
    setInput('');
    recordRecentOperator(next.name);
  }

  const wrongCount = wrongGuesses.length;

  const suggestions = useMemo(() => {
    if (!input.trim()) return [];
    return realOperators
      .filter((o) => matchesSearch(o.name, input))
      .sort((a, b) => searchRelevance(a.name, input) - searchRelevance(b.name, input))
      .slice(0, 8);
  }, [input, realOperators]);

  function submitGuess(guessName: string) {
    if (status !== 'playing' || !target) return;
    setInput('');
    inputRef.current?.focus({ preventScroll: true });

    if (guessName.toLowerCase() === target.name.toLowerCase()) {
      setStatus('won');
      return;
    }

    const nextWrong = [...wrongGuesses, guessName];
    setWrongGuesses(nextWrong);

    if (nextWrong.length >= maxGuesses) {
      setStatus('lost');
      return;
    }
    // Vasebreaker: hints are only ever revealed by manually tapping
    // them -- never automatically advanced on a wrong guess. (Themed
    // mode already has revealedCount === hintPool.length from the
    // start, so this is naturally a no-op there regardless.)
    if (!vasebreakerMode && revealedCount < hintPool.length) {
      setRevealedCount((c) => Math.min(c + hintsPerGuess, hintPool.length));
    }
  }

  /** Vasebreaker only: reveals a specific hint slot on tap, free of
   * cost -- doesn't touch guesses, wrongGuesses, or status at all. */
  function revealHintManually(index: number) {
    if (status !== 'playing' || !vasebreakerMode) return;
    setVasebreakerRevealOrder((current) => (current.includes(index) ? current : [...current, index]));
  }

  function giveUp() {
    setStatus('gaveUp');
  }

  function changeSettings() {
    // Clears the previous round's leftover state (target, hints,
    // revealed answer, play-again button) since opening settings means
    // starting a new round once they're done configuring -- otherwise
    // the old round's answer stays visible underneath the settings panel.
    setStatus('notStarted');
    setTarget(null);
    setHintPool([]);
    setRevealedCount(1);
    setVasebreakerRevealOrder([]);
    setWrongGuesses([]);
    setInput('');
  }

  const isOver = status === 'won' || status === 'lost' || status === 'gaveUp';

  const shownCount = vasebreakerMode ? vasebreakerRevealOrder.length : revealedCount;
  const remaining = maxGuesses - wrongCount;
  const modeLabel = hintMode === 'themed' ? selectedThemedMode ? text('operator.modeThemed', { theme: text(`theme.${selectedThemedMode.level}`) }) : text('operator.modeThemedNone') : text(`mode.${hintMode}`);
  // The field's own Enter picks a highlighted suggestion (or the only one); the
  // submit button and a plain Enter fall back to an exact name.
  const candidate = suggestions.find((op) => op.name.toLowerCase() === input.trim().toLowerCase())
    || (suggestions.length === 1 ? suggestions[0] : null);
  const shownIndices = vasebreakerMode
    ? [...vasebreakerRevealOrder].reverse()
    : Array.from({ length: revealedCount }, (_, i) => i);
  if (!vasebreakerMode && hintMode !== 'themed') shownIndices.reverse();
  /* The won, lost or revealed verdict, for its motion (styles/core/motion.css, U7). */
  const verdict = status === 'won' ? 'won' : status === 'lost' ? 'lost' : 'revealed';
  /* A clue card's place in the batch it arrived with, top first, so a batch decrypts down
     the column a beat apart (motion.css, U7). Fixed for the card: older cards never move. */
  const batchOrder = (index: number) => {
    if (vasebreakerMode) return 0;
    if (hintMode === 'themed') return index;
    const start = index - (index % hintsPerGuess);
    return Math.min(start + hintsPerGuess, hintPool.length) - 1 - index;
  };

  return (
    <>
      <PageMeta title={text('game.operator.name')} description={text('operator.description')} path="/games/operator-guesser" />
      <PageHeader eyebrow={<GamesEyebrow />} title={text('game.operator.name')} sub={text('operator.sub')}
        actions={<>
          {(!vasebreakerMode || status === 'notStarted') && <GameLinks />}
          {status !== 'notStarted' && <span className="badge">{vasebreakerMode ? text('operator.badgeVasebreaker', { mode: modeLabel }) : modeLabel}</span>}
        </>} />
      <main className={styles.page}>

        {status === 'notStarted' ? (
          <div className={styles.setup}>
            <div className={styles.roundSetup} aria-label={text('operator.roundSettings')}>
              <SegmentedControl label={text('operator.hintOrder')} value={hintMode}
                options={GAME_MODES.map((mode) => ({ value: mode, label: text(`mode.${mode}`), icon: <ModeIcon mode={mode} />, title: text(`mode.${mode}.description`) }))}
                onChange={(mode) => { setHintMode(mode); setCustomizeOpen(mode === 'ordered'); if (mode === 'themed') setVasebreakerMode(false); }} />
              <div className={styles.setupControls}>
              <label className={styles.numberSetting}>
                <span>{text('operator.guesses')}</span>
                <NumberInput className={styles.number} min={1} max={30} value={maxGuesses} onFocus={(e) => e.target.select()} onClick={(e) => e.currentTarget.select()} onChange={(e) => setMaxGuesses(Math.max(1, Math.min(30, Number(e.target.value) || 1)))} />
              </label>
              {hintMode !== 'themed' && (
                <div className={styles.revealSetting}>
                  <SegmentedControl label={text('operator.revealHints')} value={vasebreakerMode ? 'vasebreaker' : 'automatic'}
                    options={[{ value: 'automatic', label: text('operator.automatic') }, { value: 'vasebreaker', label: text('operator.vasebreaker') }]}
                    onChange={(value) => setVasebreakerMode(value === 'vasebreaker')} />
                </div>
              )}
              {hintMode !== 'themed' && !vasebreakerMode && (
                <label className={styles.numberSetting}>
                  <span>{text('operator.hintsPerGuess')}</span>
                  <NumberInput className={styles.number} min={1} max={10} value={hintsPerGuess} onFocus={(e) => e.target.select()} onClick={(e) => e.currentTarget.select()} onChange={(e) => setHintsPerGuess(Math.max(1, Math.min(10, Number(e.target.value) || 1)))} />
                </label>
              )}
              <div className={styles.startArea}>
                <button type="button" className="primary btn-sm" onClick={startRound} disabled={eligibleOperators.length === 0 || (hintMode === 'themed' && !themedLevel)}>{text('operator.start')}</button>

              </div>
              </div>
              {eligibleOperators.length === 0 && <p className={styles.availability} role="status">{text(hintMode === 'themed' && !themedLevel ? 'operator.pickTheme' : 'operator.noMatches')}</p>}
            </div>
            <section ref={configurationFloor.ref} className={`op-section ${styles.configuration}`} aria-labelledby="guesser-mode-heading">
              <h2 id="guesser-mode-heading">{text('operator.hints')}</h2>

              {hintMode === 'themed' ? (
                <div>
                  <h3>{text('operator.pickThemeHeading')}</h3>
                  <p className={styles.supporting}>{text('operator.themeHelp')}</p>
                  <div className={styles.themes} role="group" aria-label={text('operator.theme')}>
                    {THEMED_MODES.map((mode) => (
                      <button key={mode.level} type="button" className={`btn-bare pick-card ${styles.theme}`} aria-pressed={themedLevel === mode.level} onClick={() => setThemedLevel(mode.level)}>
                        <strong>{text(`theme.${mode.level}`)}<span aria-hidden="true">{themedLevel === mode.level ? '✓' : '+'}</span></strong>
                        <span>{mode.hints.map((h) => text(`hint.${h.type}`)).join(' · ')}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <details className={styles.disclosure} open={customizeOpen}>
                  <summary onClick={(event) => { event.preventDefault(); setCustomizeOpen((open) => !open); }}>
                    <span>{text('operator.customize')}</span><span className="filter-chip-count">{text('operator.selected', { count: hintOrder.length })}</span>
                  </summary>
                  <div className={styles.customizeBody}>
                    <p className={styles.supporting}>
                      {text(hintMode === 'ordered' ? 'operator.orderedHelp' : 'operator.randomHelp')}
                    </p>
                    <div className={styles.selectionTools}>
                      <button type="button" className="ghost" onClick={selectAllHints}>{text('operator.selectAll')}</button>
                      <button type="button" className="ghost" onClick={deselectAllHints}>{text('operator.clearSelection')}</button>
                    </div>
                    {HINT_GROUPS.map((group) => (
                      <fieldset className={styles.hintGroup} key={group.id}>
                        <legend>{text(`hintGroup.${group.id}`)}</legend>
                        <div className={styles.categories}>
                          {ALL_HINT_TYPES.filter((hint) => group.types.includes(hint.type)).map((hint) => {
                            const orderIndex = hintOrder.indexOf(hint.type);
                            const selected = orderIndex !== -1;
                            return (
                              <button key={hint.type} type="button" className={`filter-chip ${styles.category}`} aria-pressed={selected} onClick={() => toggleHintType(hint.type)}>
                                <span className={styles.check} aria-hidden="true">{selected ? hintMode === 'ordered' ? orderIndex + 1 : '✓' : ''}</span>
                                {text(`hint.${hint.type}`)}
                              </button>
                            );
                          })}
                        </div>
                      </fieldset>
                    ))}
                  </div>
                </details>
              )}
              {configurationFloor.spacer}
            </section>
          </div>
        ) : target && (
          <div className={styles.round} data-vasebreaker={vasebreakerMode} data-finished={isOver} ref={roundRef}>
            <section className={styles.evidence} aria-labelledby="hints-heading">
              <div className={`op-section ${styles.hintsHeader}`}>
                <div><h2 id="hints-heading">{text('operator.clues')}</h2>{!vasebreakerMode && <p>{text(hintMode === 'themed' ? 'operator.themedRevealed' : 'operator.newestFirst')}</p>}</div>
                <span className={styles.hintCount}>{shownCount}<span>{text('operator.revealedOf', { total: hintPool.length })}</span></span>
              </div>
              {vasebreakerMode && <div className={styles.clueGrid} role="group" aria-label={text('operator.revealClue')}>
                {hintPool.map((hint, index) => {
                  const revealed = vasebreakerRevealOrder.includes(index);
                  return <button key={index} type="button" className={`btn-bare ${styles.clueTile}`}
                    aria-label={text(revealed ? 'operator.clueRevealed' : 'operator.clueReveal', { hint: text(`hint.${hint.type}`), number: index + 1 })}
                    aria-disabled={revealed || isOver} data-revealed={revealed} data-clue-tile=""
                    onClick={() => { if (!revealed && !isOver) revealHintManually(index); }}>
                    <span>{text(`hint.${hint.type}`)}</span><span aria-hidden="true">{revealed ? '✓' : '+'}</span>
                  </button>;
                })}
              </div>}
              <div className={styles.hints} aria-live={vasebreakerMode ? 'polite' : undefined} aria-relevant="additions">
                {shownIndices.map((index) => <HintCard key={`${target.name}-${index}`} hint={hintPool[index]} order={batchOrder(index)} onZoom={setZoomedHintImage} text={text} />)}
              </div>
              {!vasebreakerMode && shownCount < hintPool.length && !isOver && (
                <p className={styles.moreHints}>{text('operator.stillHidden', { hidden: hintPool.length - shownCount, count: hintsPerGuess })}</p>
              )}
            </section>

            <aside className={styles.answerPanel} ref={answerFieldRef} aria-label={text('operator.yourAnswer')}>
              <div role="status" className={styles.roundStatus}>
                <span>{text(isOver ? 'operator.guessesUsed' : 'operator.guessesRemaining')}</span>
                <strong className={remaining <= 2 && !isOver ? styles.lastAttempts : undefined}>{isOver ? wrongCount + (status === 'won' ? 1 : 0) : remaining}<small>{text('operator.outOf', { count: maxGuesses })}</small></strong>
              </div>
              {!isOver && (
                <>
                  <div className={styles.identity}><UnknownOperator /><div><h2>{text('operator.whoIsIt')}</h2><p>{text('operator.chooseToGuess')}</p></div></div>
                  <form className={styles.guessForm} onSubmit={(e) => { e.preventDefault(); if (candidate) submitGuess(candidate.name); }}>
                    <label htmlFor="guesser-input">{text('answer.label')}</label>
                    <SearchInput id="guesser-input" inputRef={inputRef} label={text('answer.label')} name="guess" value={input} onChange={setInput}
                      placeholder={text('operator.placeholder')}
                      suggestions={suggestions} getKey={(op) => op.name}
                      renderSuggestion={(op) => <><Image src={getOperatorIconPath(op)} alt="" width={32} height={32} /><span>{op.name}</span></>}
                      onPick={(op) => submitGuess(op.name)} suggestLabel={text('operator.matching')} emptyText={text('operator.noMatching')} />
                    <button type="submit" className={`primary btn-sm ${styles.submit}`} disabled={!candidate}>{text('operator.guessOperator')}</button>
                  </form>
                </>
              )}
              <div role="status">
                {isOver && (
                  <div className={styles.result} data-outcome={status} data-round-verdict={verdict}>
                    <p className={styles.resultHeading}>{status === 'won' ? <span data-verdict-stamp="">{text('operator.identified')}</span> : text(status === 'lost' ? 'operator.outOfGuesses' : 'operator.answerRevealed')}</p>
                    <Link prefetch={false} href={operatorHref(target.name, null)} className={styles.answerCard} data-verdict-glint={verdict}>
                      <span className={styles.answerArt} data-verdict-art={verdict}><Image className={target.rarity ? `tier-${rarityLevel(target.rarity)}` : undefined} src={getOperatorIconPath(target)} alt="" width={88} height={88} /></span>
                      <span><strong>{target.name}</strong><span className={styles.answerMeta}>{target.rarity ? <><Rarity n={rarityLevel(target.rarity)} /> · </> : null}{target.class}</span><small>{text('operator.viewProfile')}</small></span>
                    </Link>
                    <p>{status === 'won' ? text('operator.found', { guesses: wrongCount + 1, clues: shownCount }) : text('operator.tryAnother')}</p>
                  </div>
                )}
              </div>
              {isOver && <div className={styles.resultActions}><button type="button" className="primary" onClick={startRound}>{text('operator.playAgain')}</button><button type="button" onClick={changeSettings}>{text('operator.changeSettings')}</button></div>}
              <div className={styles.history} data-empty={wrongCount === 0}>
                <h3>{text('operator.previous')}{wrongCount > 0 && <span>{wrongCount}</span>}</h3>
                <div role="status">
                  {wrongGuesses.length > 0 ? <ol>{wrongGuesses.map((name, i) => <li key={`${i}-${name}`} data-wrong=""><span>{name}</span><span aria-label={text('operator.incorrect')} data-wrong-mark="">×</span></li>)}</ol> : <p>{text('operator.noGuesses')}</p>}
                </div>
              </div>
              {!isOver && <button type="button" className={`ghost ${styles.giveUp}`} onClick={giveUp}>{text('operator.giveUp')}</button>}
            </aside>
          </div>
        )}
      </main>
      <dialog ref={zoomRef} className={styles.zoom} aria-label={text('operator.enlargedIcon')} onCancel={() => setZoomedHintImage(null)} onClose={() => setZoomedHintImage(null)} onClick={(e) => { if (e.target === e.currentTarget) setZoomedHintImage(null); }}>
        {zoomedHintImage && <div className={styles.zoomBody}><button type="button" className="ghost" onClick={() => setZoomedHintImage(null)}>{text('operator.closeImage')}</button><Image src={zoomedHintImage.src} alt={text(`hint.${zoomedHintImage.type}`)} width={360} height={360} sizes="(max-width: 480px) 80vw, 360px" /><p>{text(`hint.${zoomedHintImage.type}`)}</p></div>}
      </dialog>
    </>
  );
}

/** Worded by id (components/minigames/strings.ts `mode.<id>`). */
const GAME_MODES = ['randomized', 'ordered', 'themed'] as const;

function ModeIcon({ mode }: { mode: typeof GAME_MODES[number] }) {
  return <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {mode === 'randomized' ? <><path d="M3 6h3c4 0 8 12 12 12h3M3 18h3c4 0 8-12 12-12h3M18 3l3 3-3 3M18 15l3 3-3 3" /></> : mode === 'ordered' ? <><path d="M9 5h12M9 12h12M9 19h12" /><circle cx="3" cy="5" r="1" /><circle cx="3" cy="12" r="1" /><circle cx="3" cy="19" r="1" /></> : <><path d="m12 2 10 5-10 5L2 7l10-5ZM2 12l10 5 10-5M2 17l10 5 10-5" /></>}
  </svg>;
}

function UnknownOperator() {
  return <div className={styles.unknownPortrait} aria-hidden="true"><svg viewBox="0 0 80 96" fill="none"><path d="M5 18V5h13M62 5h13v13M5 78v13h13M62 91h13V78" stroke="currentColor" /><circle cx="40" cy="33" r="14" fill="currentColor" opacity=".16" /><path d="M14 77c0-18 10-29 26-29s26 11 26 29" fill="currentColor" opacity=".16" /><text x="40" y="70" textAnchor="middle" fill="currentColor" fontSize="40" fontFamily="var(--font-display)">?</text></svg></div>;
}

function HintCard({ hint, order, onZoom, text }: { hint: Hint; order: number; onZoom: (image: { src: string; type: HintType }) => void; text: SiteText<typeof GAMES_TEXT.messages> }) {
  const label = text(`hint.${hint.type}`);
  // A hint's value is the record's own text; what the code says about it is worded here.
  const value = hint.value === NOT_AVAILABLE ? text('hint.notAvailable')
    : hint.obtain ? hint.obtain.map((method) => (method.kind === 'welfare' ? text('obtain.welfare', { unlock: method.unlock }) : text(`obtain.${method.kind}`))).join(', ')
    : hint.value;
  /* Decrypted as it arrives (motion.css, U7): a stepped wipe over the laid-out text, a beat
     after the card above it in its batch (--i). */
  return <article className={styles.hintCard} data-hint-card="" style={{ '--i': order } as CSSProperties}>
    <h3>{label}</h3>
    {hint.isImage ? <button type="button" className={`btn-bare ${styles.imageHint}`} data-hint-image="" onClick={() => onZoom({ src: hint.value, type: hint.type })} aria-label={text('operator.enlarge', { hint: label })}><Image src={hint.value} alt={label} width={56} height={56} /><span>{text('operator.enlargeIcon')}</span></button> : <p>{value}</p>}
  </article>;
}

export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>("/games/operator-guesser", async () => {
  const operators = getAllOperators().map(toGuesserOperator);
  const skins: GuesserSkin[] = getAllSkins().map((s) => ({
    name: s.name,
    model: s.model,
    illustrator: s.illustrator,
  }));
  return {
    props: { operators, skins },
  };
});

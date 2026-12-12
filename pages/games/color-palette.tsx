import { withContentPage } from '@/lib/content/server';
import PageMeta from '@/components/layout/PageMeta';
import { pinAssetUrl } from '@/lib/assets/revisions';
import type { GetStaticProps } from 'next';
import Image from '@/components/content/ContentImage';
import Link from 'next/link';
import { CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import GamePreview from '@/components/minigames/GamePreview';
import GameLinks from '@/components/minigames/GameLinks';
import { shakeGuessField } from '@/components/minigames/guessMotion';
import PageHeader from '@/components/ui/PageHeader';
import SegmentedControl from '@/components/ui/SegmentedControl';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import OperatorAnswer from '@/components/minigames/OperatorAnswer';
import RoundFeedback from '@/components/minigames/RoundFeedback';
import { applyCommunityPaletteOverrides, CommunityPaletteOverrides, getPaletteCatalogue, type PaletteManifest } from '@/lib/minigames/data';
import { readShippedTable } from '@/lib/content/shippedTable';
import { newProgress, PaletteMode, PaletteOperator, pickNext, playablePalettes, submitAnswer } from '@/lib/minigames/logic';
import styles from '@/styles/games/minigames.module.css';
import { operatorHref } from '@/lib/operators/operatorHref';
import { fetchAsset } from '@/lib/assets/assetRetry';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { GAMES_TEXT } from '@/components/minigames/strings';

/** `now` is the request's clock (contentPageClock); who is released follows from it. */
interface Props { operators: PaletteOperator[]; now: number }
/** The five colors, left to right (components/minigames/strings.ts `palette.color.<id>`). */
const COLOR_LABELS = ['hair', 'clothing1', 'clothing2', 'skin', 'accent'] as const;
const MODES: PaletteMode[] = ['base', 'elite2'];

/** The round heading's wordings, all laid out so the tallest holds the height. */
const ROUND_TITLES = ['playing', 'won', 'revealed'] as const;
/** What the round last said, worded when shown: the guessed operator's name where it has one. */
type PaletteNotice = { key: 'round.alreadyTried' | 'palette.correct' | 'round.answerRevealed' } | { key: 'palette.wrong'; name: string };

export default function PaletteGame({ operators: catalogue, now }: Props) {
  const text = useSiteText(GAMES_TEXT);
  const operators = useMemo(() => playablePalettes(catalogue, now), [catalogue, now]);
  const [mode, setMode] = useState<PaletteMode>('base');
  const [target, setTarget] = useState<PaletteOperator | null>(null);
  const [progress, setProgress] = useState(newProgress);
  const [notice, setNotice] = useState<PaletteNotice | null>(null);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const [roundNumber, setRoundNumber] = useState(0);
  const roundRef = useRef<HTMLElement>(null);
  const eligible = useMemo(() => operators.filter((operator) => operator[mode]), [operators, mode]);
  const artwork = target?.[mode];
  const playing = progress.status === 'playing';
  const modeLabel = text(`palette.mode.${mode}`);
  const noticeText = !notice ? '' : 'name' in notice ? text(notice.key, { name: notice.name }) : text(notice.key);

  useEffect(() => {
    if (!roundNumber) return;
    roundRef.current?.focus({ preventScroll: true });
    roundRef.current?.scrollIntoView({ block: 'start' });
  }, [roundNumber]);
  function startRound() {
    const next = pickNext(eligible, recent, (operator) => `${mode}:${operator.name}`);
    if (!next) return;
    setTarget(next); setProgress(newProgress()); setNotice(null); setHintsUsed(0);
    setRecent((current) => [...current, `${mode}:${next.name}`].slice(-30));
    setRoundNumber((current) => current + 1);
  }
  function guess(name: string) {
    if (!target) return;
    const next = submitAnswer(progress, name, [target.name]);
    setProgress(next);
    if (next.wrong.length > progress.wrong.length) shakeGuessField(roundRef.current);
    setNotice(next === progress ? { key: 'round.alreadyTried' } : next.status === 'won' ? { key: 'palette.correct' } : { key: 'palette.wrong', name });
  }
  function changeMode() {
    setTarget(null); setHintsUsed(0); setProgress(newProgress()); setNotice(null);
  }
  return <>
    <PageMeta title={text('game.palette.name')} description={text('palette.description')} path="/games/color-palette" />
    <PageHeader trail={[{ href: '/games', label: text('eyebrow.games') }]} title={text('game.palette.name')} sub={text('palette.sub')} actions={<GameLinks />} />
    <main className={styles.page}>
      {!target ? <section className={`op-section ${styles.panel} ${styles.setup}`} aria-labelledby="palette-setup-title">
          <GamePreview game="palette" />
        <div className={styles.intro}><h2 id="palette-setup-title">{text('palette.setupTitle')}</h2><p className={styles.muted}>{text('palette.setupIntro')}</p></div>
        <div className={styles.intro}>
          <SegmentedControl label={text('palette.artworkMode')} value={mode} options={MODES.map((value) => ({ value, label: text(`palette.mode.${value}`) }))} onChange={setMode} />
          <p className={styles.muted}>{text(`palette.mode.${mode}.description`)}</p>
        </div>
        <details className={`${styles.disclosure} ${styles.rules}`}><summary>{text('palette.howChosen')}</summary><p>{text('palette.howChosenText')}</p></details>
        <p className={styles.muted}>{text('palette.released')}</p>
        <div className={styles.start}><span className={styles.muted}>{text('palette.operators', { count: eligible.length })}</span><button type="button" className="primary" disabled={!eligible.length} onClick={startRound}>{text('palette.start')}</button></div>
      </section> : artwork && <section className={`op-section ${styles.round}`} ref={roundRef} tabIndex={-1} aria-label={text('palette.challenge')}>
        <div className={styles.roundTop}><h2 className={styles.roundTitle}>{ROUND_TITLES.map((status) => <span key={status} data-off={status !== (playing || progress.status === 'won' ? progress.status : 'revealed') || undefined}>{text(`palette.title.${status}`)}</span>)}</h2><span>{text('palette.round', { mode: modeLabel, number: roundNumber })}</span></div>
        <figure className={styles.paletteClues}>
          <div key={roundNumber} className={styles.palette} data-guess-deal role="img" aria-label={text('palette.paletteLabel', { colors: artwork.colors.map((color, i) => text('palette.colorEntry', { label: text(`palette.color.${COLOR_LABELS[i]}`), color })).join('; ') })}>
            {artwork.colors.map((color, i) => <span key={i} className={styles.swatch} aria-hidden="true" style={{ '--swatch-color': color } as CSSProperties} />)}
          </div>
          <figcaption className={styles.paletteLabels} aria-hidden="true">{COLOR_LABELS.map((label) => <span key={label}>{text(`palette.color.${label}`)}</span>)}</figcaption>
        </figure>
        {(playing || hintsUsed > 0) && <div className={styles.paletteHints}>
          {playing && <div className={styles.hintControls}>
            <button type="button" disabled={hintsUsed >= 2} aria-describedby="palette-hint-help" onClick={() => setHintsUsed((current) => Math.min(2, current + 1))}>{text(hintsUsed === 0 ? 'palette.hint1' : hintsUsed === 1 ? 'palette.hint2' : 'palette.bothHints')}</button>
            <p id="palette-hint-help" className={styles.muted}>{text('palette.hintHelp')}</p>
          </div>}
          <div aria-live="polite" aria-atomic="true">
            {hintsUsed > 0 && <dl data-guess-new className={styles.revealedHints} aria-label={text('palette.revealedHints')}>
              <div><dt>{text('palette.rarity')}</dt><dd>{target.rarity ? <Rarity n={rarityLevel(target.rarity)} format="stars" /> : text('palette.unknown')}</dd></div>
              {hintsUsed > 1 && <div data-guess-new><dt>{text('palette.class')}</dt><dd>{target.class || text('palette.unknown')}</dd></div>}
            </dl>}
          </div>
        </div>}
        {playing ? <>
          <OperatorAnswer key={roundNumber} operators={eligible} onGuess={guess} />
          <RoundFeedback progress={progress} notice={noticeText} />
          <div className={styles.actions}><button type="button" className="ghost" onClick={() => { setProgress({ ...progress, status: 'revealed' }); setNotice({ key: 'round.answerRevealed' }); }}>{text('round.revealAnswer')}</button><button type="button" className="ghost" onClick={changeMode}>{text('round.changeMode')}</button></div>
        </> : <>
          <div className={styles.reveal} data-guess-result={progress.status}>
            <Image className={styles.artwork} src={encodeURI(artwork.image)} alt={text('palette.artworkAlt', { name: target.name, mode: modeLabel })} width={500} height={500} sizes="(max-width: 600px) 90vw, 440px" data-guess-portrait />
            <div className={styles.revealText}><h2 data-guess-name>{target.name}</h2><p className={styles.muted}>{text('palette.result', { outcome: progress.status === 'won' ? text('palette.found', { count: progress.wrong.length + 1 }) : text(progress.status === 'lost' ? 'palette.lost' : 'palette.compare'), hints: hintsUsed ? text('palette.hintsUsed', { count: hintsUsed }) : text('palette.noHints') })}</p><Link href={operatorHref(target.name, null)} prefetch={false} className="btn">{text('palette.viewOperator')}</Link></div>
          </div>
          <div className={styles.actions}><button type="button" className="primary" onClick={startRound}>{text('palette.next')}</button><button type="button" className="ghost" onClick={changeMode}>{text('round.changeMode')}</button></div>
        </>}
      </section>}
    </main>
  </>;
}
export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>("/games/color-palette", async () => {
  let overrides: CommunityPaletteOverrides = {};
  try {
    const response = await fetchAsset(
      pinAssetUrl('https://raw.githubusercontent.com/arkpedia/arkpedia-color-palette/main/palettes/community-overrides.json'),
      { signal: AbortSignal.timeout(5000) },
    );
    if (response.ok) {
      const payload = await response.json() as { version?: number; overrides?: CommunityPaletteOverrides };
      if (payload.version === 1 && payload.overrides && typeof payload.overrides === 'object') overrides = payload.overrides;
    }
  } catch {
    // The generated catalog remains a complete offline fallback if GitHub is
    // temporarily unavailable while Arkpedia is building.
  }
  const manifest = await readShippedTable<PaletteManifest>('color-palettes.json');
  return { props: { operators: applyCommunityPaletteOverrides(getPaletteCatalogue(manifest), overrides) } };
});

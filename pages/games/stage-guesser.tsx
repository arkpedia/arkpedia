import { usePageVisibility } from '@/lib/page-visibility/usePageVisibility';
import { useContentUrl } from '@/lib/content/context';
import PageMeta from '@/components/layout/PageMeta';
import { withContentPage } from '@/lib/content/server';
import type { GetStaticProps } from 'next';
import fs from 'fs';
import path from 'path';
import Image from '@/components/content/ContentImage';
import Link from 'next/link';
import { stageHref } from '@/lib/stages/stageLinks';
import { useEffect, useMemo, useRef, useState } from 'react';
import GameLinks, { GamesEyebrow } from '@/components/minigames/GameLinks';
import GamePreview from '@/components/minigames/GamePreview';
import PageHeader from '@/components/ui/PageHeader';
import SegmentedControl from '@/components/ui/SegmentedControl';
import SearchInput from '@/components/ui/SearchInput';
import StageAnswer from '@/components/minigames/StageAnswer';
import StageLayoutMap from '@/components/minigames/StageLayoutMap';
import StageTileLegend from '@/components/minigames/StageTileLegend';
import { normalizeAnswer, pickNext } from '@/lib/minigames/logic';
import { guessStage, newStageRound, revealStageHint, filterStagePool, StageEntry, StageCatalogue, StageAnswer as StageAnswerEntry, StageGroup, StagePool, StageLayout, StageQuestion, StageSearchMode, STAGE_HINT_AT, STAGE_HINTS, STAGE_MISTAKES } from '@/lib/minigames/stageGuesser';
import common from '@/styles/games/minigames.module.css';
import styles from '@/styles/games/stage-guesser.module.css';
import { fetchAsset } from '@/lib/assets/assetRetry';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { reducedMotion } from '@/lib/ui/reducedMotion';
import { useRecordEditorialText } from '@/lib/i18n/useRecordEditorialText';
import { GAMES_TEXT } from '@/components/minigames/strings';

interface Props { catalogueUrl: string; groups: StageGroup[]; counts: { all: number; classic: number } }
/** Worded by id (components/minigames/strings.ts `stage.collection.<id>`). */
const COLLECTIONS: StagePool[] = ['classic', 'all', 'custom'];
const HINT_NAMES = ['stage.hint.image', 'stage.hint.source'] as const;
/** What the round last said, worded when shown: the guessed stage's code, or the hint it revealed. */
type StageNotice = { key: 'stage.alreadyTried' | 'stage.accepted' | 'stage.identifiedNotice' | 'stage.lostNotice' | 'round.answerRevealed' }
  | { key: 'stage.wrong' | 'stage.wrongImage' | 'stage.wrongSource'; code: string }
  | { key: 'stage.hintRevealed'; hint: number };
const KINDS = new Set(['annihilation', 'event', 'reclamation', 'sss', 'story', 'supply']);

export default function StageGuesser({ catalogueUrl, groups, counts }: Props) {
  const isListed = usePageVisibility().includes('is');
  const text = useSiteText(GAMES_TEXT);
  const copy = useRecordEditorialText('record-stage-guesser');
  const contentUrl = useContentUrl();
  const [searchMode, setSearchMode] = useState<StageSearchMode>('connections');
  const [collection, setCollection] = useState<StagePool>('classic');
  const [questions, setQuestions] = useState<StageEntry[]>([]);
  const [answers, setAnswers] = useState<StageAnswerEntry[]>([]);
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [groupSearch, setGroupSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [typing, setTyping] = useState(false);
  const [target, setTarget] = useState<(StageQuestion & StageEntry) | null>(null);
  const loadingRef = useRef(false);
  const [round, setRound] = useState(newStageRound);
  const [roundNumber, setRoundNumber] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const [notice, setNotice] = useState<StageNotice | null>(null);
  const [mapFailed, setMapFailed] = useState(false);
  const [selectedTile, setSelectedTile] = useState<number | null>(null);
  const [mapView, setMapView] = useState<'layout' | 'image'>('layout');
  const roundRef = useRef<HTMLElement>(null);
  const eligibleCount = collection === 'custom' ? groups.filter((g) => selectedGroups.includes(g.id)).reduce((n, g) => n + g.count, 0) : counts[collection];
  const visibleGroups = groups.filter((g) => normalizeAnswer(g.label).includes(normalizeAnswer(groupSearch)));
  const bySlug = useMemo(() => new Map(answers.map((answer) => [answer.slug, answer])), [answers]);
  const playing = round.status === 'playing';
  /* The guess the reader just got wrong, whose entry flashes (motion.css, U7). Off once that
     has played: on a phone the list is hidden while the keyboard is up, and showing it again
     would flash every entry. */
  const [freshWrong, setFreshWrong] = useState<string | null>(null);
  useEffect(() => {
    if (!freshWrong) return;
    const timer = window.setTimeout(() => setFreshWrong(null), 450);
    return () => window.clearTimeout(timer);
  }, [freshWrong]);
  /* The round's verdict once it is over, for its motion (styles/core/motion.css, U7). */
  const verdict = playing ? undefined : round.status === 'won' ? 'won' : round.status === 'lost' ? 'lost' : 'revealed';
  const reason = !playing && target?.reason ? copy(target.slug, 'reason', target.reason) : null;
  const hintsShown = playing ? round.hints : STAGE_HINTS;

  useEffect(() => {
    if (!roundNumber) return;
    roundRef.current?.focus({ preventScroll: true });
    roundRef.current?.scrollIntoView({ block: 'start' });
  }, [roundNumber]);

  useEffect(() => {
    if (!typing) return;
    if (!window.matchMedia('(max-width: 800px)').matches) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const viewport = window.visualViewport;
    const update = () => {
      roundRef.current?.style.setProperty('--keyboard-height', `${viewport?.height ?? window.innerHeight}px`);
      roundRef.current?.style.setProperty('--keyboard-top', `${viewport?.offsetTop ?? 0}px`);
    };
    update();
    viewport?.addEventListener('resize', update);
    viewport?.addEventListener('scroll', update);
    return () => { document.body.style.overflow = previousOverflow; viewport?.removeEventListener('resize', update); viewport?.removeEventListener('scroll', update); };
  }, [typing]);

  async function startRound() {
    if (loadingRef.current) return;
    loadingRef.current = true; setLoading(true); setLoadError(false);
    try {
      let catalogue = questions;
      if (!catalogue.length) {
        const response = await fetchAsset(contentUrl(catalogueUrl));
        if (!response.ok) throw new Error('catalogue');
        const data = await response.json() as StageCatalogue;
        catalogue = data.entries;
        setQuestions(catalogue); setAnswers(data.answers);
      }
      const next = pickNext(filterStagePool(catalogue, collection, selectedGroups), recent, (question) => question.slug);
      if (!next) throw new Error('empty');
      const response = await fetchAsset(contentUrl(next.layoutUrl));
      if (!response.ok) throw new Error('layout');
      const layout = await response.json() as StageLayout;
      if (!layout.rows || !layout.cols || !Array.isArray(layout.tileGrid)) throw new Error('layout');
      setTarget({ ...next, layout }); setRound(newStageRound()); setNotice(null); setMapFailed(false); setMapView('layout'); setSelectedTile(null); setTyping(false);
      setRecent((previous) => [...previous, next.slug].slice(-30));
      setRoundNumber((previous) => previous + 1);
    } catch { setLoadError(true); }
    finally { setLoading(false); loadingRef.current = false; }
  }
  function guess(slug: string) {
    if (!target) return;
    const equivalent = bySlug.get(slug)?.mapKey === target.mapKey;
    const next = guessStage(round, equivalent ? target.slug : slug, target.slug);
    const wrong = next.wrong.find((code) => !round.wrong.includes(code));
    if (wrong && !reducedMotion()) setFreshWrong(wrong);
    if (next.status !== 'playing') setTyping(false);
    setRound(next);
    if ((next.hints > round.hints && round.hints === 0) || next.status !== 'playing') setMapView('image');
    const code = String(bySlug.get(slug)?.code);
    setNotice(next === round ? { key: 'stage.alreadyTried' }
      : next.status === 'won' ? { key: equivalent && slug !== target.slug ? 'stage.accepted' : 'stage.identifiedNotice' }
      : next.status === 'lost' ? { key: 'stage.lostNotice' }
      : { key: next.hints > round.hints ? next.hints === 1 ? 'stage.wrongImage' : 'stage.wrongSource' : 'stage.wrong', code });
  }
  const noticeText = !notice ? '' : 'hint' in notice ? text(notice.key, { hint: text(HINT_NAMES[notice.hint]) })
    : 'code' in notice ? text(notice.key, { code: notice.code }) : text(notice.key);
  const collectionLabel = (id: StagePool) => text(`stage.collection.${id}`);

  return <>
    <PageMeta title={text('game.stage.name')} description={text('stage.description')} path="/games/stage-guesser" />
    <PageHeader eyebrow={<GamesEyebrow />} title={text('game.stage.name')} sub={text('stage.sub')} actions={<GameLinks />} />
    <main className={common.page}>
      {!target ? <section className={`op-section ${common.panel} ${common.setup}`} aria-labelledby="stage-setup-title">
        <div className={styles.setupGrid}>
          <div className={styles.setupMain}>
            <div className={common.intro}><h2 id="stage-setup-title">{text('stage.setupTitle')}</h2><p className={common.muted}>{text('stage.setupIntro')}</p></div>
            <fieldset className={styles.collections} disabled={loading}><legend>{text('stage.chooseCollection')}</legend>
              <SegmentedControl label={text('stage.collection')} value={collection} options={COLLECTIONS.map((id) => ({ value: id, label: collectionLabel(id) }))} onChange={setCollection} />
              <p className={common.muted}>{collection === 'classic' ? text('stage.classicHelp', { count: counts.classic }) : text(collection === 'custom' ? 'stage.customHelp' : 'stage.allHelp')}</p>
            </fieldset>
            {collection === 'custom' && <fieldset className={styles.custom} disabled={loading}><legend>{text('stage.chooseSources')}</legend>
              <SearchInput id="stage-groups" label={text('stage.findSources')} value={groupSearch} onChange={setGroupSearch} placeholder={text('stage.findPlaceholder')} />
              <div className={styles.groupActions}><button type="button" className="ghost" onClick={() => setSelectedGroups((previous) => [...new Set([...previous, ...visibleGroups.map((g) => g.id)])])}>{text(groupSearch ? 'stage.selectMatching' : 'stage.selectAll')}</button><button type="button" className="ghost" onClick={() => setSelectedGroups([])}>{text('stage.clearSelection')}</button><span>{text('stage.sourcesSelected', { count: selectedGroups.length })}</span></div>
              <div className={styles.groupList}>{visibleGroups.map((g) => <label key={g.id} className="check"><input type="checkbox" checked={selectedGroups.includes(g.id)} onChange={(e) => setSelectedGroups((previous) => e.target.checked ? [...previous, g.id] : previous.filter((id) => id !== g.id))} /><span>{g.label}<small>{KINDS.has(g.kind) ? text(`stage.kind.${g.kind as 'story'}`) : g.kind.replace(/_/g, ' ')} · {text('stage.groupStages', { count: g.count })}</small></span></label>)}{!visibleGroups.length && <p>{text('stage.noSources')}</p>}</div>
            </fieldset>}
            <div className={common.start}><span className={common.muted}>{text('stage.stagesSelected', { count: eligibleCount })}</span><button type="button" className="primary" disabled={!eligibleCount || loading} onClick={startRound}>{text(loading ? 'stage.loading' : 'stage.start')}</button></div>
            {loadError && <p role="alert">{text('stage.loadError')}</p>}
          </div>
          <aside className={styles.instructions} aria-labelledby="stage-rules-title">
            <GamePreview game="stage" />
            <h3 id="stage-rules-title">{text('stage.howToPlay')}</h3>
            <p>{text('stage.rule1')}</p>
            <p>{text('stage.rule2')}</p>
            <p>{text('stage.rule3')}</p>
          </aside>
        </div>
      </section> : <section className={`${common.round} ${styles.round} ${typing && playing ? styles.typing : ''}`} ref={roundRef} tabIndex={-1} aria-label={text('stage.challenge')}>
        {typing && playing && <div className={styles.typingBar}><span>{text('stage.guessesLeft', { count: STAGE_MISTAKES - round.wrong.length })}</span><button type="button" className="ghost btn-sm" onMouseDown={(e) => e.preventDefault()} onClick={() => { document.getElementById('stage-answer')?.blur(); setTyping(false); }}>{text('stage.doneTyping')}</button></div>}
        <div className={common.roundTop}><h2 data-title-state={verdict ?? 'playing'}>{verdict === 'won' ? <span data-verdict-stamp="">{text('stage.identified')}</span> : text(playing ? 'stage.which' : 'stage.theAnswer')}</h2><span>{text('stage.round', { number: roundNumber, collection: collectionLabel(collection) })}</span></div>
        <div className={styles.layout}>
          <div className={styles.mapColumn}>
            <SegmentedControl className={styles.mapViews} label={text('stage.mapView')} value={mapView === 'image' && !mapFailed ? 'image' : 'layout'}
              options={[{ value: 'layout', label: text('stage.layout') }, { value: 'image', label: text('stage.hint.image'), disabled: mapFailed || hintsShown < 1 }]}
              onChange={setMapView} />
            <figure className={styles.mapFigure}>
              <div className={`${styles.mapFrame} ${mapView === 'layout' || mapFailed ? styles.layoutFrame : ''}`} data-verdict-glint={verdict}>
                {mapView === 'image' && hintsShown >= 1 && !mapFailed
                  ? <Image key={target.slug} src={target.image} alt={playing ? text('stage.mapToIdentify') : text('stage.mapOf', { code: target.code, name: target.name })} fill sizes="(max-width: 800px) 100vw, 650px" onError={() => { setMapFailed(true); setMapView('layout'); }} />
                  : <StageLayoutMap layout={target.layout} selectedTile={selectedTile} onSelect={(index) => setSelectedTile(selectedTile === index ? null : index)} />}
              </div>
              <figcaption>{text(mapView === 'image' && !mapFailed ? 'stage.hint.image' : 'stage.arkpediaLayout')}{!playing && <> · {target.version ?? text('stage.normalVersion')}</>}</figcaption>
            </figure>
            {(mapView === 'layout' || mapFailed) && <StageTileLegend key={roundNumber} layout={target.layout} selected={selectedTile} onSelect={setSelectedTile} />}
            {mapFailed && <p className={styles.mapError} role="alert">{text('stage.mapError')}</p>}
            {!playing && <p className={styles.context} lang={reason?.lang}>{reason?.text}</p>}
          </div>
          <div className={styles.playColumn}>
            {playing ? <>
              <div className={styles.attempts} aria-label={text('stage.remainingLabel', { count: STAGE_MISTAKES - round.wrong.length })}>
                <strong>{STAGE_MISTAKES - round.wrong.length}</strong><span>{text('stage.remaining')}</span>
              </div>
              <StageAnswer key={roundNumber} stages={answers} onGuess={guess} onTypingChange={setTyping} mode={searchMode} onModeChange={setSearchMode} />
              <p className={styles.notice} role="status">{noticeText || text('stage.anyStage')}</p>
              {round.wrong.length > 0 && <ul className={common.wrong} aria-label={text('feedback.incorrect')}>{round.wrong.map((slug) => <li key={slug} data-wrong={slug === freshWrong || undefined}>{bySlug.get(slug)?.code}</li>)}</ul>}
              <div className={styles.hintControl}>
                <button type="button" disabled={round.hints >= STAGE_HINTS} onClick={() => { setRound(revealStageHint(round)); if (round.hints === 0) setMapView('image'); setNotice({ key: 'stage.hintRevealed', hint: round.hints }); }}>{round.hints < STAGE_HINTS ? text('stage.revealHint', { hint: text(HINT_NAMES[round.hints]) }) : text('stage.allHints')}</button>
                <small>{round.hints < STAGE_HINTS ? text('stage.unlocksAfter', { hint: text(HINT_NAMES[round.hints]), count: STAGE_HINT_AT[round.hints] }) : text('stage.bothHints')}</small>
              </div>
            </> : <div className={styles.answer} role="status" data-round-verdict={verdict}>
              {notice?.key === 'stage.accepted' && <p>{noticeText}</p>}<strong className={styles.code}>{target.code}</strong><h3>{target.name}</h3>
              <p>{round.status === 'won' ? text('stage.found', { wrong: round.wrong.length, hints: round.hints }) : text(round.status === 'lost' ? 'stage.lost' : 'stage.revealed')}</p>
              <Link href={stageHref(target.slug, isListed)} prefetch={false} className="btn">{text('stage.explore')}</Link>
            </div>}
            <div className={styles.hints} aria-label={text('stage.hints')} aria-live="polite">
              {hintsShown >= 2 && <section><h3>{text('stage.hint.source')}</h3><p>{target.source}</p></section>}
            </div>
          </div>
        </div>
        {loadError && <p role="alert">{text('stage.loadError')}</p>}
        <div className={styles.footer}>
          {playing ? <button type="button" className="ghost" onClick={() => { setRound({ ...round, status: 'revealed' }); setMapView('image'); setNotice({ key: 'round.answerRevealed' }); }}>{text('round.revealAnswer')}</button> : <button type="button" className="primary" disabled={loading} onClick={startRound}>{text(loading ? 'stage.loading' : 'stage.next')}</button>}
          <button type="button" className="ghost" disabled={loading} onClick={() => { setTarget(null); setTyping(false); setLoadError(false); }}>{text('stage.changeCollection')}</button>
        </div>
      </section>}
    </main>
  </>;
}
export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>("/games/stage-guesser", async () => ({ props: JSON.parse(fs.readFileSync(path.join(process.cwd(), 'public/stage-guesser/manifest.json'), 'utf8')) as Props }));

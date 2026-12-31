import TerraWeather from '@/components/ui/TerraWeather';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import { fetchAsset } from '@/lib/assets/assetRetry';
import { privateReview } from '@/lib/i18n/review/privateReview';
import { ContentImg } from '@/components/content/ContentImage';
import type { TeamDeployOverride } from '@/components/stages/StageDeployBar';
import OperatorComparison from '@/components/ccb/OperatorComparison';
import BattleplanDialog from '@/components/ccb/BattleplanDialog';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import StyledSelect from '@/components/ui/StyledSelect';
import { useHeightFloor } from '@/components/ui/useHeightFloor';
import type { StageBook } from '@/lib/is-planner/stageTypes';
import type { RunData, RunState } from '@/lib/is-planner/runTypes';
import { preferredSeason, restoreRun, rememberRun, lateFloor, initialOperation, stageDestination, linkKey, plannerLink, readPlannerLink, type GuideProgress } from '@/lib/is-planner/session';
import { stagesForFloor, hasOpeningBonus, minDifficulty } from '@/lib/is-planner/stages';
import { defaultRunState, runBuffs, allowedSquads, selectedOptions } from '@/lib/is-planner/runs';
import { TEXT, formatRunStat } from './strings';
import { themeSeason, type Theme } from '@/lib/is-planner/themes';
import { Archive, Artifacts, Settings } from './RunControls';
import { Stages } from './Stages';
import styles from './Planner.module.css';

const Guide = dynamic(() => import('./Guide'), {
  loading: () => <p role="status" className={styles.pending}>{TEXT.guideLoading}</p>,
});

interface SeasonData { book: StageBook; run: RunData }
// Authenticated review builds block every API. Their signed-in readers
// can still load the matching season pair shipped with that exact build.
async function loadSeason(season: number, signal: AbortSignal): Promise<SeasonData> {
  const read = async (response: Response) => {
    if (!response.ok) throw new Error('Season unavailable');
    return response.json();
  };
  if (privateReview(window.location.origin)) {
    const [book, run] = await Promise.all(['stages', 'runs'].map(key =>
      fetchAsset(`/_tables/is-planner/${key}-${season}.json`, { signal }).then(read)));
    return { book, run };
  }
  return read(await fetch(`/api/is-planner/${season}`, { signal }));
}

type Surface = 'planner' | 'archive' | 'guide';
type Dialog = { artifact?: string } | 'settings' | 'reset';
type Roster = Record<string, string>;

function Themes({ themes, season, choose }: { themes: Theme[]; season: number; choose: (id: number) => void }) {
  const [hover, setHover] = useState<number>();
  const active = hover ?? season;
  const [missingArt, setMissingArt] = useState<number[]>([]);
  const missing = (id: number) => setMissingArt(previous => [...previous, id]);
  return <div role="group" aria-label={TEXT.seasons} className={styles.themes} style={{ '--count': themes.length } as CSSProperties}
    onPointerLeave={() => setHover(undefined)} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setHover(undefined);
    }}>
    <TerraWeather season={season} />
    {themes.map((theme, index) => <button type="button" data-is-theme={theme.id} key={theme.id} aria-pressed={season === theme.id}
      data-open={active === theme.id || undefined}
      style={{ '--index': index, '--shift': theme.id > active ? 1 : 0 } as CSSProperties}
      className={`btn-bare ${styles.theme}`} aria-label={TEXT.themeName(theme.id, theme.name) + (theme.cnOnly ? ` · ${TEXT.cnServerLabel}` : '')}
      onPointerEnter={event => { if (event.pointerType === 'mouse') setHover(theme.id); }}
      onFocus={event => { if (event.currentTarget.matches(':focus-visible')) setHover(theme.id); }}
      onClick={() => { setHover(undefined); choose(theme.id); }}>
      <span className={styles.slice} data-is-slice="">
      {theme.art && !missingArt.includes(theme.id) && <span data-is-art="" className={styles.banner}>
        <ContentImg src={theme.art} onError={() => missing(theme.id)} width={640} height={320} alt="" style={{ objectPosition: theme.rightArt ? 'right' : theme.focus }} />
        {theme.rightArt && <ContentImg src={theme.rightArt} onError={() => missing(theme.id)} width={640} height={320} alt="" style={{ objectPosition: 'left' }} />}
        {theme.foreground && <ContentImg className={styles.foreground} src={theme.foreground} onError={() => missing(theme.id)} width={640} height={320} alt="" />}
      </span>}
      <span className={styles.caption}><b>{TEXT.themeNumber(theme.id)}{theme.cnOnly && <small className={styles.cn}>{TEXT.cnServer}</small>}</b><span>{theme.short}</span><strong>{theme.name}</strong></span>
      </span>
    </button>)}
  </div>;
}

export default function Planner({ icons, tileLegend, themes }: { icons: Roster; tileLegend: unknown; themes: Theme[] }) {
  const router = useRouter();
  // A late default-season response must not replace a season the reader just requested.
  const [switching, setSwitching] = useState<number>();
  const season = switching ?? preferredSeason(router.query.season, themes);
  const [cache, setCache] = useState<Record<number, SeasonData>>({});
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const data = cache[season];

  useEffect(() => {
    if (!router.isReady) return;
    // A link to a theme the list does not offer opens another one: show its address instead.
    if (router.query.season !== undefined && themeSeason(router.query.season, themes) === undefined) {
      void router.replace({ query: { season } }, undefined, { shallow: true, scroll: false });
    }
  }, [router, router.isReady, router.query.season, season, themes]);
  useEffect(() => {
    if (data) return;
    const controller = new AbortController();
    loadSeason(season, controller.signal)
      .then(records => {
        if (records.book?.season !== season || records.run?.season !== season) throw new Error('Season mismatch');
        if (!controller.signal.aborted) setCache(previous => ({ ...previous, [season]: records }));
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [season, data, retry]);

  return <div className={styles.planner}>
    <Themes themes={themes} season={season} choose={next => {
      if (season === next) return;
      setFailed(false);
      setSwitching(next);
      void router.replace({ query: { season: next } }, undefined, { shallow: true, scroll: false })
        .finally(() => setSwitching(current => current === next ? undefined : current));
    }} />
    {!data && <div className={styles.pending} role="status">
      {failed ? <>{TEXT.unavailable} <button type="button" className="btn" onClick={() => { setFailed(false); setRetry(value => value + 1); }}>{TEXT.retry}</button></> : TEXT.loading}
    </div>}
    {/* Keep a reader's squad and run choices while comparing other seasons. */}
    {Object.values(cache).map(records => <div hidden={records.book.season !== season} key={records.book.season}>
      <Expedition {...records} theme={themes.find(theme => theme.id === records.book.season)} tileLegend={tileLegend} active={!switching && records.book.season === season} icons={icons} />
    </div>)}
  </div>;
}

const endingAnchor = (season: number, id: string) => `is${season}-ending-${id}`;
const floorLabel = (floor: string) => /^\d+$/.test(floor) ? `${TEXT.floor} ${floor}` : floor;

function Expedition({ book, run, icons, active, tileLegend, theme }: SeasonData & { icons: Roster; tileLegend: unknown; active: boolean; theme: Theme | undefined }) {
  const router = useRouter();
  const operators = useMemo(() => Object.keys(icons).sort((a, b) => a.localeCompare(b)), [icons]);
  const [initial] = useState(() => restoreRun(book, run, operators));
  const [state, setState] = useState<RunState>(initial.state);
  const [difficulty, setDifficulty] = useState(initial.difficulty);
  const [floor, setFloor] = useState(initial.floor);
  const [depth, setDepth] = useState(initial.depth);
  const [selected, setSelected] = useState(initial.selected);
  const [operation, setOperation] = useState(initial.operation);
  const [progress, setProgress] = useState(initial.progress);
  const [teamOperators, setTeamOperators] = useState<ReadonlyMap<string, TeamDeployOverride>>(() => new Map());
  const [members, setMembers] = useState(initial.members);
  useEffect(() => {
    rememberRun(book, { state, difficulty, floor, depth, selected, operation, members, progress });
  }, [book, state, difficulty, floor, depth, selected, operation, members, progress]);
  const [surface, setSurface] = useState<Surface>('planner');
  const [dialog, setDialog] = useState<Dialog>();
  const [reset, setReset] = useState(0);
  const [ending, setEnding] = useState<string>();
  // The address follows what the reader sees (season, floor, stage, guide or archive and an
  // open ending), so any view can be shared. Addresses this planner wrote are not links to
  // follow: only one that arrives from elsewhere (search, a stage page, a pasted link) moves
  // the view, and only then does the page scroll to it.
  const written = useRef<string[]>([]);
  const ownsQuery = router.query.season === undefined || router.query.season === String(book.season);
  const queryKey = linkKey(router.query);
  const [seen, setSeen] = useState<string>();
  const [linked, setLinked] = useState<string>();
  // A new link can arrive without the planner unmounting (e.g. via search). Resolve it
  // before mounting the player, so a saved map never briefly plays first.
  if (active && router.isReady && ownsQuery && seen !== queryKey) {
    setSeen(queryKey);
    if (!written.current.includes(queryKey)) follow(readPlannerLink(router.query, book, run));
  }
  function follow(link: ReturnType<typeof readPlannerLink>) {
    const target = stageDestination(book, link.stage, { selected, operation, floor, depth, difficulty });
    if (target) {
      setFloor(target.floor);
      setDepth(target.depth);
      setSelected(target.selected);
      setOperation(target.operation);
      if (target.difficulty !== difficulty) changeDifficulty(target.difficulty);
      setSurface('planner');
      setDialog(undefined);
      setLinked(link.stage);
      return;
    }
    if (link.floor) {
      if (link.floor !== floor) activateFloor(link.floor);
      else if (selected) select('');
    }
    if (link.view) {
      setSurface(link.view);
      setDialog(undefined);
      if (link.ending) {
        const id = link.ending;
        setProgress(current => ({ ...current, [id]: { open: true, checked: current[id]?.checked ?? [] } }));
        setEnding(id);
        setLinked(id);
      }
    } else if (link.floor) setSurface('planner');
  }
  const height = useHeightFloor(book.season);
  const beforeStage = useRef(0);
  const content = useRef<HTMLDivElement>(null);
  const team = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const stage = book.stages.find(value => value.id === selected);
  const buffs = useMemo(() => runBuffs(run, state, difficulty, { floor, kind: stage?.kind }), [run, state, difficulty, floor, stage?.kind]);
  const mapView = surface === 'planner';
  const close = () => setDialog(undefined);
  const floorsBar = useRef<HTMLDivElement>(null);
  // Whichever bar is pinned: all the controls, or on a phone only the floor row.
  const pinnedBar = useCallback(() => [controls.current, floorsBar.current].find(bar => {
    if (!bar) return false;
    const style = getComputedStyle(bar);
    return style.position === 'sticky' && style.display !== 'contents';
  }) ?? null, []);
  const jump = useCallback((target: HTMLElement | null) => {
    if (!target) return;
    const bar = pinnedBar();
    const bottom = bar
      ? parseFloat(getComputedStyle(bar).top) + bar.getBoundingClientRect().height
      : (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 60);
    const y = target.getBoundingClientRect().top - bottom - 10;
    if (Math.abs(y) > 8) window.scrollBy({ top: y, behavior: 'instant' });
  }, [pinnedBar]);
  const reveal = useCallback(() => {
    jump(content.current);
    content.current?.focus({ preventScroll: true });
  }, [jump]);
  const slug = stage?.variants[operation.index]?.slug;
  const linkedStage = surface === 'planner' && linked && slug === linked ? linked : undefined;
  useEffect(() => {
    if (!linkedStage) return;
    beforeStage.current = 0;
    const frame = requestAnimationFrame(reveal);
    return () => cancelAnimationFrame(frame);
  }, [linkedStage, reveal]);
  // The guide loads on demand: wait for the linked ending to render, then bring it under the bar.
  const linkedEnding = surface === 'guide' && linked && linked === ending ? linked : undefined;
  useEffect(() => {
    if (!linkedEnding) return;
    let frame = 0;
    let tries = 0;
    const find = () => {
      const target = document.getElementById(endingAnchor(book.season, linkedEnding));
      if (target) jump(target);
      else if (++tries < 120) frame = requestAnimationFrame(find);
    };
    frame = requestAnimationFrame(find);
    return () => cancelAnimationFrame(frame);
  }, [linkedEnding, book.season, jump]);
  useEffect(() => {
    // Forget addresses the router has caught up with, so following the same link later still works.
    const index = written.current.indexOf(queryKey);
    if (index >= 0) written.current.splice(0, index + 1);
  }, [queryKey]);
  useEffect(() => {
    if (!active || !router.isReady || !ownsQuery) return;
    const query = plannerLink({ season: book.season, floor, stage: slug, surface, ending });
    const key = linkKey(query as unknown as Record<string, unknown>);
    if (key === linkKey(router.query)) return;
    written.current = [...written.current.slice(-15), key];
    void router.replace({ query: { ...query } }, undefined, { shallow: true, scroll: false });
  }, [active, router, ownsQuery, book.season, floor, slug, surface, ending]);
  function openGuide(next: GuideProgress) {
    const opened = Object.keys(next).find(id => next[id].open && !progress[id]?.open);
    if (opened) setEnding(opened);
    else if (ending && !next[ending]?.open) setEnding(undefined);
    setLinked(undefined);
    setProgress(next);
  }
  function show(next: Surface) {
    setSurface(next);
    requestAnimationFrame(reveal);
  }
  function select(id: string) {
    setLinked(undefined);
    setSelected(id);
    setOperation(initialOperation);
  }
  function activateFloor(next: string, stageId = '') {
    setFloor(next);
    if (Number(next)) setDepth(Number(next));
    else if (lateFloor(next, book)) setDepth(6);
    else setDepth(Math.min(depth, 6));
    if (stageId) beforeStage.current = 0;
    select(stageId);
  }
  function switchFloor(next: string) {
    const current = content.current;
    const bar = pinnedBar();
    const obscured = current && bar && current.getBoundingClientRect().top < bar.getBoundingClientRect().bottom;
    activateFloor(next);
    if (obscured) requestAnimationFrame(() => jump(content.current));
  }
  function changeDifficulty(next: number) {
    setState({
      ...state,
      squad: allowedSquads(run, next).some(s => s.id === state.squad) ? state.squad : '',
      choices: Object.fromEntries(run.mechanics.map(c => [
        c.id, selectedOptions(c, state.choices[c.id] ?? [], next).map(item => item.id),
      ])),
    });
    if (!hasOpeningBonus(book, next)) setOperation(current => current.opening ? { ...current, opening: false } : current);
    setDifficulty(next);
  }
  const chooseDifficulty = <StyledSelect label={TEXT.difficulty} className={styles.difficulty}
    value={String(difficulty)} onChange={value => {
      const next = Number(value);
      if (stage && !stagesForFloor(book, floor, depth, next).includes(stage)) select('');
      changeDifficulty(next);
    }}
    menuMinWidth={190} menuMaxHeight={340}
    options={book.difficulties.map(row => ({ value: String(row.level), label: row.name }))}
    renderValue={option => book.season === 1 ? option.label : <>{TEXT.difficulty} · {Number(option.value) < 0 ? TEXT.easy : option.value}</>} />;
  const modalProps = { run, state, change: setState, close, difficulty };
  return <div ref={active ? height.ref : undefined} className={styles.body}>
    {book.season === 1 && <p className={`hint ${styles.cnNote}`}>
      {theme?.noticeUrl ? <a href={theme.noticeUrl} target="_blank" rel="noopener noreferrer">{TEXT.history} <ExternalLinkIcon /></a> : TEXT.history}
      {' · '}{TEXT.historicalNote}
      {theme?.sourceUrl && <> <a href={theme.sourceUrl} target="_blank" rel="noopener noreferrer">{TEXT.source} <ExternalLinkIcon /></a></>}
    </p>}
    {theme?.cnOnly && <p className={`hint ${styles.cnNote}`}>{TEXT.cnNote}</p>}
    <div ref={controls} className={styles.sticky}>
      <div className={styles.actions} data-planning={mapView || undefined}>
        {mapView ? <>
          {chooseDifficulty}
          <button className="btn" onClick={() => setDialog('settings')}>{TEXT.setting}</button>
          <button className="btn" onClick={() => setDialog({})}>{TEXT.artifacts}{state.artifacts.length ? ` · ${state.artifacts.length}` : ''}</button>
          <button className="btn" onClick={() => {
            jump(team.current);
            team.current?.querySelector('input')?.focus({preventScroll: true});
          }}>{TEXT.squad}</button>
          <button className={`btn ghost ${styles.reset}`} aria-label={TEXT.resetRun} onClick={() => setDialog('reset')}>{TEXT.reset}</button>
        </> : <button className="btn primary" onClick={() => show('planner')}>← {TEXT.backToRun}</button>}
        {surface !== 'guide' && run.endings.length > 0 && <button className="btn ghost" onClick={() => show('guide')}>{TEXT.guide}</button>}
        {surface !== 'archive' && <button className="btn ghost" onClick={() => show('archive')}>{TEXT.archive}</button>}
      </div>
      {mapView && <div ref={floorsBar} role="group" aria-label={TEXT.floor} className={styles.floors}>
        <StyledSelect label={TEXT.floor} value={floor} className={styles.floorSelect}
          onChange={switchFloor}
          options={book.floors.map(item => ({ value: item, label: floorLabel(item) }))} />
        {book.floors.map(item => <button key={item} className={`btn-bare ${styles.tab}`}
          aria-pressed={item === floor} onClick={() => switchFloor(item)}>{floorLabel(item)}</button>)}
        {!Number(floor) && !(book.lateFloors && lateFloor(floor, book)) && <StyledSelect label={TEXT.depth} value={String(depth)}
          renderValue={option => `${TEXT.compactDepth} ${option.value}`} onChange={next => {
          if (stage && !stagesForFloor(book, floor, Number(next), difficulty).includes(stage)) select('');
          setDepth(Number(next));
        }}
          // Older themes run a seventh depth after their late floor. A book naming its own late
          // floors (IS7) has none, so they sit at depth 6 with nothing to choose.
          options={(lateFloor(floor, book) ? [6, 7] : [1, 2, 3, 4, 5, 6]).map(i => ({ value: String(i), label: `${TEXT.depth} · ${i}` }))} />}
      </div>}
    </div>
    <div ref={content} tabIndex={-1} className={styles.content}>
      {surface === 'guide' && <Guide openArtifact={artifact => setDialog({ artifact })} run={run} theme={theme} progress={progress} change={openGuide} anchor={id => endingAnchor(book.season, id)} />}
      {surface === 'archive' && <Archive book={book} run={run} difficulty={difficulty} open={value => {
        if (difficulty < (minDifficulty(value) ?? -1)) return;
        activateFloor(value.floors[0], value.id);
        show('planner');
      }} />}
      <div hidden={!mapView}>
        <Stages key={floor} playingSurface={active && mapView} tileLegend={tileLegend} teamOperators={teamOperators} {...{ book, floor, depth, stage, difficulty, buffs, reveal, operation }}
          setOperation={next => {
            if (next.index !== operation.index) setLinked(undefined);
            setOperation(next);
          }}
          select={id => { if (id) beforeStage.current = window.scrollY; select(id); }}
          restore={() => window.scrollTo({ top: beforeStage.current, behavior: 'instant' })} />
        <div ref={team} className={styles.team}>
          <OperatorComparison format={formatRunStat} key={reset} initialTeam={reset ? undefined : initial.members} onTeamChange={setMembers} onTeamDeployChange={setTeamOperators}
            operators={operators} icons={icons} contracts={buffs.contracts} presetBoard={null} about={TEXT.about} emptyText={TEXT.emptyTeam} />
        </div>
      </div>
    </div>
    {dialog === 'settings' && <Settings {...modalProps} />}
    {typeof dialog === 'object' && <Artifacts {...modalProps} initialId={dialog.artifact} />}
    {dialog === 'reset' && <BattleplanDialog label={TEXT.confirm} onClose={close}>
      <p>{TEXT.resetDetail}</p>
      <div className={styles.row}>
        <button className="btn ghost" onClick={close}>{TEXT.cancel}</button>
        <button className="btn danger" onClick={() => {
          setState(defaultRunState(run)); setMembers([]); setProgress({}); setDifficulty(0); activateFloor(book.floors[0]); setReset(value => value + 1); close();
          requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        }}>{TEXT.reset}</button>
      </div>
    </BattleplanDialog>}
    {active && height.spacer}
  </div>;
}

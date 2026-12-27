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
import SegmentedControl from '@/components/ui/SegmentedControl';
import { FLOOR as F } from './floorStrings';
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
import { floorData, floorName, floorNumber, routeStatus, withGuide, type GuideSection } from '@/lib/is-planner/guide';
import { RouteTracker } from './RouteTracker';
import { Stages } from './Stages';
import styles from './Planner.module.css';

const Guide = dynamic(() => import('./Guide'), {
  loading: () => <p role="status" className={styles.pending}>{TEXT.guideLoading}</p>,
});

const FloorMap = dynamic(() => import('./FloorMap'), {
  loading: () => <p role="status" className={styles.pending}>{TEXT.loading}</p>,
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
    const guide = season === 7 ? await fetchAsset('/_tables/is-planner/guide-7.json', { signal }).then(read).catch(() => null) : null;
    return { book, run: withGuide(run, guide) };
  }
  return read(await fetch(`/api/is-planner/${season}`, { signal }));
}

type Surface = 'planner' | 'archive' | 'guide' | 'route';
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
  const [pinned, pin] = useState(initial.pinned);
  const [beginner, setBeginner] = useState(initial.beginner ?? []);
  const [floorMaps, setFloorMaps] = useState(initial.floorMaps ?? {});
  const [example, setExample] = useState(false);
  const [fromMap, setFromMap] = useState(false);
  const [section, setSection] = useState<GuideSection>('endings');
  const [encounter, selectEncounter] = useState<string>();
  const target = run.endings.find(value => value.id === pinned);
  const route = target && routeStatus(target, progress[target.id]?.checked ?? [], state.artifacts);
  const [teamOperators, setTeamOperators] = useState<ReadonlyMap<string, TeamDeployOverride>>(() => new Map());
  const [members, setMembers] = useState(initial.members);
  useEffect(() => {
    rememberRun(book, { state, difficulty, floor, depth, selected, operation, members, progress, pinned, beginner, floorMaps });
  }, [book, state, difficulty, floor, depth, selected, operation, members, progress, pinned, beginner, floorMaps]);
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
    setFromMap(false);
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
      if (link.view === 'route') setExample(link.example === '1');
      setSection(link.section ?? 'endings');
      selectEncounter(link.encounter);
      setEnding(link.ending);
      setDialog(undefined);
      if (link.ending) {
        const id = link.ending;
        setProgress(current => ({ ...current, [id]: { open: true, checked: current[id]?.checked ?? [] } }));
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
  const routing = surface === 'route';
  const mapView = surface === 'planner' || routing;
  const mapFloor = floorNumber(run.guide, floor);
  const data = useMemo(() => floorData(run.guide, mapFloor), [mapFloor, run.guide]);
  const close = () => setDialog(undefined);
  const floorsBar = useRef<HTMLDivElement>(null);
  // Whichever bar is pinned: all the controls, or on a phone only the floor row.
  const pinnedBar = useCallback(() => [controls.current, floorsBar.current].find(bar => {
    if (!bar) return false;
    const style = getComputedStyle(bar);
    return style.position === 'sticky' && style.display !== 'contents';
  }) ?? null, []);
  const pinnedBottom = useCallback(() => {
    const bar = pinnedBar();
    return bar
      ? parseFloat(getComputedStyle(bar).top) + bar.getBoundingClientRect().height
      : (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 60);
  }, [pinnedBar]);
  const jump = useCallback((target: HTMLElement | null) => {
    if (!target) return;
    const y = target.getBoundingClientRect().top - pinnedBottom() - 10;
    if (Math.abs(y) > 8) window.scrollBy({ top: y, behavior: 'instant' });
  }, [pinnedBottom]);
  const alignGuide = useCallback(() => {
    // On phones the action row scrolls with the page. Keep Back to run in reach.
    jump(pinnedBar() ? content.current : controls.current?.querySelector<HTMLElement>(':scope > div') ?? null);
  }, [jump, pinnedBar]);
  const reveal = useCallback(() => {
    const operationPanel = content.current?.querySelector<HTMLElement>('[data-is-operation]');
    jump(operationPanel?.offsetParent ? operationPanel : content.current);
    content.current?.focus({ preventScroll: true });
  }, [jump]);
  useEffect(() => {
    if (!active || !routing) return;
    const frame = requestAnimationFrame(reveal);
    return () => cancelAnimationFrame(frame);
  }, [active, routing, reveal]);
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
    const query = plannerLink({ season: book.season, floor, stage: slug, surface, example, ending, section, encounter });
    const key = linkKey(query as unknown as Record<string, unknown>);
    if (key === linkKey(router.query)) return;
    written.current = [...written.current.slice(-15), key];
    void router.replace({ query: { ...query } }, undefined, { shallow: true, scroll: false });
  }, [active, router, ownsQuery, book.season, floor, slug, surface, example, ending, section, encounter]);
  function openGuide(next: GuideProgress) {
    const opened = Object.keys(next).find(id => next[id].open && !progress[id]?.open);
    if (opened) setEnding(opened);
    else if (ending && !next[ending]?.open) setEnding(undefined);
    setLinked(undefined);
    setProgress(next);
  }
  function show(next: Surface) {
    if (routing && (next === 'guide' || next === 'archive')) setFromMap(true);
    setSurface(next);
    requestAnimationFrame(reveal);
  }
  function pinFromGuide(id?: string) {
    pin(id);
    if (!id) return;
    // Return to the tracker, even if an operation remains open underneath.
    setLinked(undefined);
    setSurface(fromMap ? 'route' : 'planner');
    requestAnimationFrame(() => {
      jump(content.current);
      content.current?.focus({ preventScroll: true });
    });
  }
  function visit(next: GuideSection, id?: string) {
    if (routing) setFromMap(true);
    setSection(next);
    setLinked(undefined);
    selectEncounter(next === 'encounters' ? id : undefined);
    if (next === 'endings' && id) {
      setEnding(id);
      setProgress(current => ({ ...current, [id]: { open: true, checked: current[id]?.checked ?? [] } }));
      setLinked(id);
      setSurface('guide');
    } else show('guide');
  }
  function openStage(value: StageBook['stages'][number]) {
    if (difficulty < (minDifficulty(value) ?? -1)) return;
    setFromMap(routing);
    activateFloor(routing && value.floors.includes(floor) ? floor : value.floors[0], value.id);
    show('planner');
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
    if (!floorData(run.guide, floorNumber(run.guide, next))) setSurface('planner');
    if (next !== '2') setExample(false);
    setFromMap(false);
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
        </> : <button className="btn primary" onClick={() => show(fromMap ? 'route' : 'planner')}>← {fromMap ? F.back : TEXT.backToRun}</button>}
        {surface !== 'guide' && run.endings.length > 0 && <button className="btn ghost" onClick={() => visit('endings')}>{TEXT.guide}</button>}
        {surface !== 'archive' && <button className="btn ghost" onClick={() => show('archive')}>{TEXT.archive}</button>}
      </div>
      {mapView && <div ref={floorsBar} role="group" aria-label={TEXT.floor} className={styles.floors}>
        <StyledSelect label={TEXT.floor} value={floor} className={styles.floorSelect}
          onChange={switchFloor}
          options={book.floors.map(item => ({ value: item, label: floorLabel(item) }))} />
        {book.floors.map(item => <button key={item} className={`btn-bare ${styles.tab}`}
          aria-pressed={item === floor} onClick={() => switchFloor(item)}>{floorLabel(item)}</button>)}
        {!!data && <SegmentedControl label={F.view} className={styles.floorView}
          value={routing ? 'route' : 'planner'} options={[{ value: 'planner', label: F.stages }, { value: 'route', label: F.map }]}
          onChange={next => { select(''); setFromMap(false); show(next); }} />}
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
      {surface === 'guide' && <Guide openArtifact={artifact => setDialog({ artifact })} run={run} theme={theme} progress={progress}
        change={openGuide} anchor={id => endingAnchor(book.season, id)} owned={state.artifacts}
        {...{ book, section, route, openStage, encounter, selectEncounter, visit, beginner, setBeginner, alignGuide }}
        pin={pinFromGuide}
        switchSection={value => { setLinked(undefined); setSection(value); requestAnimationFrame(alignGuide); }} />}
      {surface === 'archive' && <Archive book={book} run={run} difficulty={difficulty} open={openStage} />}
      <div hidden={!mapView}>
        {book.season === 7 && <RouteTracker compact={routing} {...{ run, route, visit }} pin={id => pin(id || undefined)}
          open={artifact => setDialog({ artifact })} owned={state.artifacts} complete={(id, key) => {
            const entry = progress[id] ?? { open: false, checked: [] };
            setProgress({ ...progress, [id]: { ...entry, checked: [...entry.checked, key] } });
          }} />}
        {run.guide && data && (routing || fromMap) && <div hidden={!routing}>
          <FloorMap key={reset} active={active && routing} guide={run.guide} data={data} floor={mapFloor} maps={floorMaps}
            inventory={{ artifacts: run.artifacts, owned: state.artifacts, setOwned: artifacts => setState(current => ({ ...current, artifacts })) }}
            change={(number, draft) => {
              const name = floorName(run.guide, number);
              if (!book.floors.includes(name)) return;
              if (number !== mapFloor) activateFloor(name);
              setFloorMaps(prev => ({ ...prev, [number]: draft }));
            }}
            {...{ route, example, setExample, visit, openStage }} stages={stagesForFloor(book, floor, depth, difficulty)} />
        </div>}
        {!routing && <Stages key={floor} pinnedBottom={pinnedBottom} playingSurface={active && mapView}
          returnToMap={fromMap ? () => { select(''); show('route'); } : undefined} tileLegend={tileLegend} teamOperators={teamOperators} {...{ book, floor, depth, stage, difficulty, buffs, reveal, operation }}
          setOperation={next => {
            if (next.index !== operation.index) setLinked(undefined);
            setOperation(next);
          }}
          select={id => { if (id) beforeStage.current = window.scrollY; select(id); }}
          restore={() => window.scrollTo({ top: beforeStage.current, behavior: 'instant' })} />}
        <div ref={team} className={styles.team}>
          <OperatorComparison format={formatRunStat} key={reset} initialTeam={reset ? undefined : initial.members} onTeamChange={setMembers} onTeamDeployChange={setTeamOperators}
            operators={operators} icons={icons} contracts={buffs.contracts} presetBoard={null} about={TEXT.about} emptyText={TEXT.emptyTeam} />
        </div>
      </div>
    </div>
    {dialog === 'settings' && <Settings {...modalProps} />}
    {typeof dialog === 'object' && <Artifacts {...modalProps} route={route} initialId={dialog.artifact} />}
    {dialog === 'reset' && <BattleplanDialog label={TEXT.confirm} onClose={close}>
      <p>{TEXT.resetDetail}</p>
      <div className={styles.row}>
        <button className="btn ghost" onClick={close}>{TEXT.cancel}</button>
        <button className="btn danger" onClick={() => {
          setFloorMaps({}); setExample(false); setFromMap(false); setSurface('planner');
          setState(defaultRunState(run)); setMembers([]); setProgress({}); pin(undefined); setBeginner([]); setEnding(undefined); setSection('endings'); selectEncounter(undefined); setDifficulty(0); activateFloor(book.floors[0]); setReset(value => value + 1); close();
          requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        }}>{TEXT.reset}</button>
      </div>
    </BattleplanDialog>}
    {active && height.spacer}
  </div>;
}

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import { fetchAsset } from '@/lib/assets/assetRetry';
import { privateReview } from '@/lib/i18n/review/privateReview';
import { ContentImg } from '@/components/content/ContentImage';
import type { TeamDeployOverride } from '@/components/stages/StageDeployBar';
import OperatorComparison from '@/components/ccb/OperatorComparison';
import BattleplanDialog from '@/components/ccb/BattleplanDialog';
import StyledSelect from '@/components/ui/StyledSelect';
import { useHeightFloor } from '@/components/ui/useHeightFloor';
import type { StageBook } from '@/lib/is-planner/stageTypes';
import type { RunData, RunState } from '@/lib/is-planner/runTypes';
import { preferredSeason, rememberSeason, restoreRun, rememberRun, lateFloor, initialOperation, stageDestination } from '@/lib/is-planner/session';
import { stagesForFloor, hasOpeningBonus, minDifficulty } from '@/lib/is-planner/stages';
import { defaultRunState, runBuffs, allowedSquads, selectedOptions } from '@/lib/is-planner/runs';
import { TEXT, formatRunStat } from './strings';
import type { Theme } from '@/lib/is-planner/themes';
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
type Dialog = 'artifacts' | 'settings' | 'reset';
type Roster = Record<string, string>;

function Themes({ themes, season, choose }: { themes: Theme[]; season: number; choose: (id: number) => void }) {
  const [hover, setHover] = useState<number>();
  const active = hover ?? season;
  return <div role="group" aria-label={TEXT.seasons} className={styles.themes} style={{ '--count': themes.length } as CSSProperties}
    onPointerLeave={() => setHover(undefined)} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setHover(undefined);
    }}>
    {themes.map((theme, index) => <button type="button" data-is-theme="" key={theme.id} aria-pressed={season === theme.id}
      data-open={active === theme.id || undefined}
      style={{ '--index': index, '--shift': theme.id > active ? 1 : 0 } as CSSProperties}
      className={`btn-bare ${styles.theme}`} aria-label={TEXT.themeName(theme.id, theme.name)}
      onPointerEnter={event => { if (event.pointerType === 'mouse') setHover(theme.id); }}
      onFocus={event => { if (event.currentTarget.matches(':focus-visible')) setHover(theme.id); }}
      onClick={() => { setHover(undefined); choose(theme.id); }}>
      <span className={styles.slice} data-is-slice="">
      <ContentImg src={theme.art} width={640} height={320} alt="" style={{objectPosition: theme.focus}} />
      <span className={styles.caption}><b>{TEXT.themeNumber(theme.id)}</b><span>{theme.short}</span><strong>{theme.name}</strong></span>
      </span>
    </button>)}
  </div>;
}

export default function Planner({ icons, tileLegend, themes }: { icons: Roster; tileLegend: unknown; themes: Theme[] }) {
  const router = useRouter();
  const [season, setSeason] = useState(() => preferredSeason(router.query.season, themes));
  const [cache, setCache] = useState<Record<number, SeasonData>>({});
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const data = cache[season];

  useEffect(() => {
    if (!router.isReady) return;
    setSeason(preferredSeason(router.query.season, themes));
  }, [router.isReady, router.query.season, themes]);
  useEffect(() => {
    rememberSeason(season);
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
      setSeason(next);
      void router.replace({ query: { season: next } }, undefined, { shallow: true, scroll: false });
    }} />
    {!data && <div className={styles.pending} role="status">
      {failed ? <>{TEXT.unavailable} <button type="button" className="btn" onClick={() => { setFailed(false); setRetry(value => value + 1); }}>{TEXT.retry}</button></> : TEXT.loading}
    </div>}
    {/* Keep a reader's squad and run choices while comparing other seasons. */}
    {Object.values(cache).map(records => <div hidden={records.book.season !== season} key={records.book.season}>
      <Expedition {...records} theme={themes.find(theme => theme.id === records.book.season)} tileLegend={tileLegend} active={records.book.season === season} icons={icons} />
    </div>)}
  </div>;
}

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
  // A new stages link can arrive without the planner unmounting (e.g. via search).
  // Resolve it before mounting the player, so a saved map never briefly plays first.
  const request = active && router.isReady && router.query.season === String(book.season)
    && typeof router.query.stage === 'string' ? router.query.stage : undefined;
  const [address, setAddress] = useState<string>();
  if (address !== request) {
    setAddress(request);
    const target = stageDestination(book, request, { selected, operation, floor, depth, difficulty });
    if (target) {
      setFloor(target.floor);
      setDepth(target.depth);
      setSelected(target.selected);
      setOperation(target.operation);
      if (target.difficulty !== difficulty) changeDifficulty(target.difficulty);
      setSurface('planner');
      setDialog(undefined);
    }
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
  const jump = useCallback((target: HTMLElement | null) => {
    if (!target) return;
    const bar = controls.current;
    const bottom = bar && getComputedStyle(bar).position === 'sticky'
      ? parseFloat(getComputedStyle(bar).top) + bar.getBoundingClientRect().height
      : (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 60);
    const y = target.getBoundingClientRect().top - bottom - 10;
    if (Math.abs(y) > 8) window.scrollBy({ top: y, behavior: 'instant' });
  }, []);
  const reveal = useCallback(() => {
    jump(content.current);
    content.current?.focus({ preventScroll: true });
  }, [jump]);
  const linkedStage = stage?.variants[operation.index]?.slug === address ? address : undefined;
  useEffect(() => {
    if (!linkedStage) return;
    beforeStage.current = 0;
    const frame = requestAnimationFrame(reveal);
    return () => cancelAnimationFrame(frame);
  }, [linkedStage, reveal]);
  function clearStageLink() {
    if (!request) return;
    const query = { ...router.query };
    delete query.stage;
    void router.replace({ query }, undefined, { shallow: true, scroll: false });
  }
  function show(next: Surface) {
    setSurface(next);
    requestAnimationFrame(reveal);
  }
  function select(id: string) {
    clearStageLink();
    setSelected(id);
    setOperation(initialOperation);
  }
  function activateFloor(next: string, stageId = '') {
    setFloor(next);
    if (Number(next)) setDepth(Number(next));
    else if (lateFloor(next)) setDepth(6);
    else setDepth(Math.min(depth, 6));
    if (stageId) beforeStage.current = 0;
    select(stageId);
  }
  function switchFloor(next: string) {
    const current = content.current;
    const obscured = current && controls.current && current.getBoundingClientRect().top < controls.current.getBoundingClientRect().bottom;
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
    renderValue={option => <>{TEXT.difficulty} · {Number(option.value) < 0 ? TEXT.easy : option.value}</>} />;
  const modalProps = { run, state, change: setState, close, difficulty };
  return <div ref={active ? height.ref : undefined} className={styles.body}>
    <div ref={controls} className={styles.sticky}>
      <div className={styles.actions} data-planning={mapView || undefined}>
        {mapView ? <>
          {chooseDifficulty}
          <button className="btn" onClick={() => setDialog('settings')}>{TEXT.setting}</button>
          <button className="btn" onClick={() => setDialog('artifacts')}>{TEXT.artifacts}{state.artifacts.length ? ` · ${state.artifacts.length}` : ''}</button>
          <button className="btn" onClick={() => {
            jump(team.current);
            team.current?.querySelector('input')?.focus({preventScroll: true});
          }}>{TEXT.squad}</button>
          <button className={`btn ghost ${styles.reset}`} aria-label={TEXT.resetRun} onClick={() => setDialog('reset')}>{TEXT.reset}</button>
        </> : <button className="btn primary" onClick={() => show('planner')}>← {TEXT.backToRun}</button>}
        {surface !== 'guide' && run.endings.length > 0 && <button className="btn ghost" onClick={() => show('guide')}>{TEXT.guide}</button>}
        {surface !== 'archive' && <button className="btn ghost" onClick={() => show('archive')}>{TEXT.archive}</button>}
      </div>
      {mapView && <div role="group" aria-label={TEXT.floor} className={styles.floors}>
        <StyledSelect label={TEXT.floor} value={floor} className={styles.floorSelect}
          onChange={switchFloor}
          options={book.floors.map(item => ({ value: item, label: floorLabel(item) }))} />
        {book.floors.map(item => <button key={item} className={`btn-bare ${styles.tab}`}
          aria-pressed={item === floor} onClick={() => switchFloor(item)}>{floorLabel(item)}</button>)}
        {!Number(floor) && <StyledSelect label={TEXT.depth} value={String(depth)}
          renderValue={option => `${TEXT.compactDepth} ${option.value}`} onChange={next => {
          if (stage && !stagesForFloor(book, floor, Number(next), difficulty).includes(stage)) select('');
          setDepth(Number(next));
        }}
          options={(lateFloor(floor) ? [6, 7] : [1, 2, 3, 4, 5, 6]).map(i => ({ value: String(i), label: `${TEXT.depth} · ${i}` }))} />}
      </div>}
    </div>
    <div ref={content} tabIndex={-1} className={styles.content}>
      {surface === 'guide' && <Guide run={run} theme={theme} progress={progress} change={setProgress} />}
      {surface === 'archive' && <Archive book={book} run={run} difficulty={difficulty} open={value => {
        if (difficulty < (minDifficulty(value) ?? -1)) return;
        activateFloor(value.floors[0], value.id);
        show('planner');
      }} />}
      <div hidden={!mapView}>
        <Stages key={floor} playingSurface={active && mapView} tileLegend={tileLegend} teamOperators={teamOperators} {...{ book, floor, depth, stage, difficulty, buffs, reveal, operation }}
          setOperation={next => {
            if (next.index !== operation.index) clearStageLink();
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
    {dialog === 'artifacts' && <Artifacts {...modalProps} />}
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

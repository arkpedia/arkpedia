import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import SegmentedControl from '@/components/ui/SegmentedControl';
import StyledSelect from '@/components/ui/StyledSelect';
import XButton from '@/components/ui/XButton';
import { useHeightFloor } from '@/components/ui/useHeightFloor';
import { matchesSearch } from '@/lib/search/searchNormalize';
import { catalogueItems, defaultKindsForGame, ensureGameRarities, TIER_KINDS, TIER_RARITIES, type TierCatalogue, type TierGame } from '@/lib/tier-list/catalogue';
import {
  AXIS_ENDS, AXIS_LINES, AXIS_OF, BINGO_MARK_COLOR, BINGO_SIZE, CHART_KINDS, CHART_SIDE, MAX_CHART_LABEL, MAX_CHART_TITLE,
  bingoResizeRemovesContent, cellLabelColor, chartGrid, chartPlaced, chartPool, chartTitle, clearChart, filledBingoIndexes,
  isBingoFreeCell, placeInCell, placePoint, removeGridLine, resizeBingo, resizeGrid, setAxis, setAxisLine, setBingoFree,
  setBingoMarkColor, setCellColor, setCellLabel, setChartKind, setChartTitle, setGridLabel, shuffleBingo, toggleBingoMark, unplace,
  type ChartKind, type ChartState,
} from '@/lib/tier-list/chart';
import { CHART_PARAM, decodeChart, encodeChart, type ChartShareMode, type SharedChart } from '@/lib/tier-list/chartShare';
import { chartQuizPool, scoreChartQuiz, type QuizScore } from '@/lib/tier-list/quiz';
import type { Edition } from '@/lib/edition/editions';
import { chartStores, newChart } from '@/lib/tier-list/chartStore';
import { CHART_STRINGS } from '@/lib/tier-list/chartStrings';
import { useChartStrings, useTierListStrings } from '@/lib/tier-list/useMakerStrings';
import { sharePayload } from '@/lib/tier-list/share';
import { clampZoom, labelInk } from '@/lib/tier-list/state';
import ChartShareImage from './ChartShareImage';
import { GameSwitchOverlay, KindFilters, PoolWindow, Tile, TileControls, useLanded, useMakerGame } from './makerParts';
import ShareLinkDialog from './ShareLinkDialog';
import { isModeMark, isSvgMark, isWideTile, tileImage } from './tierTile';
import { useTierDrag, type TierDrop } from './useTierDrag';
import { BoardSaveButton } from '@/components/account/BoardLibrary';
import MakerSaveNotice from './MakerSaveNotice';
import MakerViewer from './MakerViewer';
import styles from './TierList.module.css';

type Change = (state: ChartState) => ChartState;
const CELL = 'cell:';
const BINGO_SIZES = Array.from({ length: BINGO_SIZE.max - BINGO_SIZE.min + 1 }, (_, index) => {
  const size = BINGO_SIZE.min + index;
  return { value: String(size), label: CHART_STRINGS.bingoDimensions(size) };
});

/** The chart on screen and the one way to change it: the reader's saved chart, or one opened
 *  from a link (`#chart=`), which is held in memory so it can never overwrite theirs unless
 *  they keep it (the Tier List maker's rule, components/community/TierListMaker.tsx). */
function useShownChart(edition: Edition) {
  const store = chartStores[edition];
  const [saved, save] = store.use();
  const [shared, setShared] = useState<SharedChart | null>(null);
  const [broken, setBroken] = useState(false);
  const [keepFailed, setKeepFailed] = useState(false);
  const sharedRef = useRef(shared);
  useEffect(() => { sharedRef.current = shared; }, [shared]);
  useEffect(() => {
    let current = 0;
    const read = () => {
      setKeepFailed(false);
      const turn = ++current;
      const payload = sharePayload(window.location.hash, CHART_PARAM);
      if (!payload) { setShared(null); return; }
      void decodeChart(payload).then((chart) => { if (turn === current) { setShared(chart); setBroken(!chart); } });
    };
    read();
    window.addEventListener('hashchange', read);
    return () => { current += 1; window.removeEventListener('hashchange', read); };
  }, []);
  const update = useCallback((change: Change) => {
    if (sharedRef.current) setShared((chart) => (chart ? { ...chart, state: change(chart.state) } : chart)); else save(change);
  }, [save]);
  const leave = useCallback((keep: boolean) => {
    // A quiz is never kept: its grid is someone's answer sheet, not a chart of the reader's.
    if (keep && sharedRef.current && sharedRef.current.mode !== 'quiz' && !store.write(sharedRef.current.state)) {
      setKeepFailed(true);
      return;
    }
    setKeepFailed(false);
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    setShared(null);
  }, [store]);
  return { state: shared?.state ?? saved, update, shared, broken, keepFailed, dismissBroken: () => setBroken(false), leave };
}

export default function ChartMaker({ catalogue, edition, onGameChange }: { catalogue: TierCatalogue; edition: Edition; onGameChange?: (game: TierGame) => void }) {
  const T = useTierListStrings(), C = useChartStrings();
  const cellVerdicts = useMemo(() => ({ right: C.quizRight, wrong: C.quizWrong }), [C]);
  const items = useMemo(() => catalogueItems(catalogue), [catalogue]);
  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const { state, update, shared, broken, keepFailed, dismissBroken, leave } = useShownChart(edition);
  const [query, setQuery] = useState('');
  // The pool sits under the chart until opened as a floating tool.
  const [detached, setDetached] = useState(false);
  const [imaging, setImaging] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [score, setScore] = useState<QuizScore | null>(null);
  const [bingoMode, setBingoMode] = useState<'edit' | 'play'>('edit');
  const bingo = state.kind === 'bingo';
  const playing = bingo && bingoMode === 'play';

  const root = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const floor = useHeightFloor('chart-maker');
  const landed = useLanded();
  const { land } = landed;

  const { wasDrag } = useTierDrag({
    root, ghost, mark,
    carried: useCallback((id: string) => [id], []),
    onDrop: useCallback((ids: string[], drop: TierDrop) => {
      if (playing) return;
      update((current) => {
        if ('row' in drop && drop.row.startsWith(CELL) && current.kind !== 'axes') return placeInCell(current, ids, Number(drop.row.slice(CELL.length)), drop.index);
        if ('plane' in drop && current.kind === 'axes') return ids.reduce((next, id) => placePoint(next, id, drop.x, drop.y), current);
        return unplace(current, ids);
      });
      // Settles where it went; one put back in the pool does not.
      if (('row' in drop && drop.row.startsWith(CELL)) || 'plane' in drop) land(ids);
      setScore(null); // a quiz's marks are for the placements they were worked out from
    }, [playing, update, land]),
  });

  const handleGameSwitch = useCallback((next: TierGame) => {
    update((current) => ({
      ...current,
      kinds: defaultKindsForGame(next),
      rarities: ensureGameRarities(next, current.rarities),
    }));
  }, [update]);
  const { game, sweep, switchGame, clearSweep } = useMakerGame(edition, state.kinds, onGameChange, handleGameSwitch);

  const quiz = shared?.mode === 'quiz' ? shared.solution ?? null : null;
  const pool = useMemo(() => (quiz ? chartQuizPool(items, state, quiz) : chartPool(items, state)), [items, state, quiz]);
  const markOf = (id: string) => (score?.right.has(id) ? 'right' as const : score?.wrong.has(id) ? 'wrong' as const : undefined);
  // A quiz from another address is another quiz: its marks go with it.
  useEffect(() => { setScore(null); }, [quiz]);
  const shown = useMemo(() => (query.trim() ? pool.filter((item) => matchesSearch(item.name, query)) : pool), [pool, query]);
  const placed = useMemo(() => chartPlaced(state).filter(id => byId.has(id)), [state, byId]);
  const placedCount = placed.length;
  const placedOrder = useMemo(() => new Map(placed.map((id, index) => [id, index])), [placed]);
  const resize = !quiz && state.kind === 'grid';
  const { cols, rows, cells } = chartGrid(state);
  const wideBingo = bingo && cols > BINGO_SIZE.default;
  const hasCenter = cols % 2 === 1;
  const showHeaders = !bingo && state.showGridHeaders;
  const showLabels = bingo || state.showCellLabels;
  const canMakeImage = placedCount > 0 || bingo || (state.kind === 'grid' && !state.showCellLabels);
  const empty = query.trim() && pool.length ? T.poolEmptySearch : quiz ? T.poolEmptyQuiz : !state.kinds.length ? T.poolEmptyFilters : T.poolEmptyDone;
  const markColor = state.bingo?.markColor ?? BINGO_MARK_COLOR;
  const makerStyle = {
    '--zoom': state.zoom / 100,
    '--bingo-mark': markColor,
    '--bingo-mark-ink': labelInk(markColor) === 'dark' ? '#14181c' : '#ffffff',
  } as CSSProperties;
  const gridHeaders = (line: 'col' | 'row') => {
    const column = line === 'col';
    const labels = column ? state.columnLabels : state.rowLabels;
    const labelOf = column ? C.columnLabel : C.rowLabel;
    const placeholderOf = column ? C.columnPlaceholder : C.rowPlaceholder;
    const remove = column ? C.removeColumn : C.removeRow;
    const canRemove = !quiz && labels.length > CHART_SIDE.min;
    if (!state.showGridHeaders && !canRemove) return null;
    return labels.map((label, index) => (
      <div key={index} className={styles.gridHeader} style={{ gridColumn: column ? index + 2 : 1, gridRow: column ? 1 : index + 2 }}>
        {state.showGridHeaders && (quiz
          ? <span className={styles.gridHeaderText}>{label}</span>
          : <textarea rows={2} className={styles.axisLabel} value={label} maxLength={MAX_CHART_LABEL} aria-label={labelOf(index + 1)} placeholder={placeholderOf(index + 1)} onChange={(event) => update((current) => setGridLabel(current, line, index, event.target.value))} />)}
        {canRemove && <XButton dense label={remove(index + 1)} title={remove(index + 1)} onClick={() => update((current) => removeGridLine(current, line, index))} />}
      </div>
    ));
  };

  return (
    <div ref={root} className={styles.maker} style={makerStyle} data-detached={detached && !playing ? '' : undefined} data-names={state.names ? '' : undefined}>
      {(shared || broken) && (
        <div className={`panel ${styles.shared}`} role="status">
          <span>{shared ? C.sharedNotice[shared.mode] : C.sharedBroken}</span>
          {keepFailed && <span role="alert">{T.keepFailed}</span>}
          {shared ? <>
            {!quiz && <button type="button" className="primary btn-sm" onClick={() => { if (window.confirm(C.keepSharedConfirm)) leave(true); }}>{T.keepShared}</button>}
            <button type="button" className="ghost" onClick={() => leave(false)}>{T.backToMine}</button>
          </> : <XButton label={T.done} onClick={dismissBroken} />}
        </div>
      )}

      {/* A quiz sets its own pool, and its grid is locked: the cells are the question. */}
      {!quiz && !playing && <KindFilters edition={edition} game={game} rarities={state.rarities} kinds={state.kinds}
        onGame={switchGame}
        onRarity={(rarity, on) => update((current) => ({ ...current, rarities: TIER_RARITIES.filter((r) => (r === rarity ? on : current.rarities.includes(r))) }))}
        onKind={(kind, on) => update((current) => ({ ...current, kinds: TIER_KINDS.filter((k) => (k === kind ? on : current.kinds.includes(k))) }))} />}

      <section className="op-section" aria-labelledby="chart-board">
        <h2 id="chart-board">{C.boardHeading}</h2>
        <div ref={floor.ref}>
          {!playing && <div className={styles.boardHead}>
            <div className={styles.titleTools}>
              <input type="text" className={styles.name} value={chartTitle(state)} maxLength={MAX_CHART_TITLE} readOnly={!!quiz}
                aria-label={bingo ? C.bingoTitle : C.titleLabel} placeholder={bingo ? C.bingoTitle : C.titlePlaceholder}
                onChange={(event) => update((current) => setChartTitle(current, event.target.value))} />
              {!shared && <BoardSaveButton draft={{ kind: 'chart', state }} onOpened={() => { setQuery(''); setBingoMode('edit'); }} />}
            </div>
            <TileControls names={state.names} zoom={state.zoom} onNames={(names) => update((current) => ({ ...current, names }))} onZoom={(zoom) => update((current) => ({ ...current, zoom: clampZoom(zoom) }))} />
          </div>}
          {!quiz && <div className={styles.chartBar}>
            <SegmentedControl label={C.version} value={state.kind} onChange={(kind: ChartKind) => update((current) => setChartKind(current, kind))} options={CHART_KINDS.map((kind) => ({ value: kind, label: C.kinds[kind] }))} />
            {bingo && <SegmentedControl label={C.bingoMode} value={bingoMode} onChange={setBingoMode}
              options={[{ value: 'edit', label: C.bingoModes.edit }, { value: 'play', label: C.bingoModes.play }]} />}
            {playing && <label className={`btn ghost btn-sm ${styles.bingoMarkPicker}`}>
              <span className={styles.bingoMarkSwatch} aria-hidden="true" />
              {C.bingoMarkColor}
              <input type="color" value={markColor} onChange={(event) => update(current => setBingoMarkColor(current, event.target.value))} />
            </label>}
            {bingo && !playing && <>
              <StyledSelect label={C.bingoSize} value={String(cols)} options={BINGO_SIZES} onChange={(value) => {
                const size = Number(value);
                if (!bingoResizeRemovesContent(state, size) || window.confirm(C.bingoResizeConfirm)) {
                  update((current) => resizeBingo(current, size));
                }
              }} />
              <label className="check">
                <input type="checkbox" disabled={!hasCenter} checked={hasCenter && (state.bingo?.free ?? false)} onChange={(event) => update((current) => setBingoFree(current, event.target.checked))} />
                {hasCenter ? C.bingoFree : C.bingoFreeOdd}
              </label>
              <button type="button" className="ghost" disabled={filledBingoIndexes(state).length < 2} onClick={() => {
                const rolls = Array.from({ length: BINGO_SIZE.max ** 2 }, () => Math.random());
                update(current => shuffleBingo(current, rolls));
              }}>{C.bingoShuffle}</button>
            </>}
            {/* Either axis can go, or both: for a chart that ranks along one line, or none. */}
            {state.kind === 'grid' ? (
              <div className={styles.checks} role="group" aria-label={C.gridLabels}>
                <label className="check">
                  <input type="checkbox" checked={state.showGridHeaders} onChange={(event) => update((current) => ({ ...current, showGridHeaders: event.target.checked }))} />
                  {C.showGridHeaders}
                </label>
                <label className="check">
                  <input type="checkbox" checked={state.showCellLabels} onChange={(event) => update((current) => ({ ...current, showCellLabels: event.target.checked }))} />
                  {C.showCellLabels}
                </label>
              </div>
            ) : state.kind === 'axes' && (
              <div className={styles.checks} role="group" aria-label={C.axisLines}>
                {AXIS_LINES.map((line) => (
                  <label key={line} className="check">
                    <input type="checkbox" checked={state.lines[line]} onChange={(event) => update((current) => setAxisLine(current, line, event.target.checked))} />
                    {C.axisLine[line]}
                  </label>
                ))}
              </div>
            )}
          </div>}

          {bingo && chartTitle(state) && <h3 className={`entity-title ${styles.bingoTitle}`}>{chartTitle(state)}</h3>}
          {state.kind !== 'axes' ? (
            <div className={showHeaders || wideBingo ? styles.chartScroll : undefined}
              role={wideBingo ? 'region' : undefined} aria-label={wideBingo ? C.bingoBoard : undefined} tabIndex={wideBingo ? 0 : undefined}>
              <div className={styles.chartFrame} data-bingo={bingo ? '' : undefined} data-bingo-wide={wideBingo ? '' : undefined}
                data-headers={showHeaders ? '' : undefined} data-cell-labels={showLabels ? '' : undefined} style={{ '--chart-cols': cols, '--chart-rows': rows } as CSSProperties}>
                {!bingo && gridHeaders('col')}
                {!bingo && gridHeaders('row')}
                <div className={styles.chartGrid}>
                  {cells.map((cell, index) => {
                    const free = isBingoFreeCell(state, index);
                    const row = Math.floor(index / cols) + 1, col = (index % cols) + 1;
                    const placedItems = free ? [] : cell.items.flatMap(id => byId.get(id) ?? []);
                    if (playing) {
                      const prompt = free ? C.bingoFree : cell.label;
                      const content = [prompt, ...placedItems.map(item => item.name)].filter(Boolean).join(', ');
                      const marked = state.bingo?.marks.includes(index) ?? false;
                      return <button key={index} type="button" className={`btn-bare ${styles.chartCell} ${styles.bingoPlayCell}`}
                        aria-label={C.bingoSquare(row, col, content)} aria-pressed={marked}
                        data-text-only={placedItems.length ? undefined : ''} data-free={free ? '' : undefined}
                        onClick={() => update(current => toggleBingoMark(current, index))}>
                        {placedItems.length > 0 && <span className={styles.bingoPlayArt}>
                          {placedItems.map(item => (
                            <ContentImg
                              key={item.id}
                              src={tileImage(item)}
                              alt=""
                              width={isWideTile(item) ? 114 : 64}
                              height={64}
                              data-kind={item.kind}
                              data-wide={isWideTile(item) ? '' : undefined}
                              data-mode-mark={isModeMark(item) ? '' : undefined}
                              data-svg-mark={isSvgMark(item) ? '' : undefined}
                            />
                          ))}
                        </span>}
                        {prompt && <span className={styles.bingoPlayLabel}>{prompt}</span>}
                      </button>;
                    }
                    if (free) return <div key={index} className={styles.bingoFree} data-no-drop="">{C.bingoFree}</div>;
                    const color = cellLabelColor(state, index);
                    const textOnly = bingo && !placedItems.length;
                    const labels = showHeaders ? [state.rowLabels[row - 1], state.columnLabels[col - 1]] : [];
                    if (showLabels) labels.push(cell.label);
                    const label = labels.map(value => value.trim()).filter(Boolean).join(', ');
                    const rowTarget = `${CELL}${index}`;
                    return (
                      <div key={index} className={styles.chartCell} style={{ '--cell-color': color } as CSSProperties}
                        data-ink={labelInk(color)} data-text-only={textOnly ? '' : undefined} data-custom-color={cell.color ? '' : undefined}
                        data-row={textOnly ? rowTarget : undefined}>
                        {!textOnly && <div className={styles.cellItems} data-row={rowTarget} role="group" aria-label={C.cellItems(label, row, col)}>
                          {placedItems.map(item => <Tile key={item.id} item={item} mark={markOf(item.id)} markOrder={markOf(item.id) && placedOrder.get(item.id)} landed={landed.of(item.id)} verdicts={cellVerdicts} />)}
                        </div>}
                        {showLabels && <div className={textOnly ? styles.bingoPrompt : styles.cellBar}>
                          {bingo
                            ? <label className={styles.bingoPromptField}>
                              <textarea className={styles.cellLabel} value={cell.label} rows={1} maxLength={MAX_CHART_LABEL} aria-label={C.cellLabel(row, col)} placeholder={C.cellPlaceholder} onChange={(event) => update((current) => setCellLabel(current, index, event.target.value))} />
                            </label>
                            : <input type="text" className={styles.cellLabel} value={cell.label} maxLength={MAX_CHART_LABEL} readOnly={!!quiz} aria-label={C.cellLabel(row, col)} placeholder={C.cellPlaceholder} onChange={(event) => update((current) => setCellLabel(current, index, event.target.value))} />}
                          {!quiz && <label className={styles.cellColor} title={C.cellColor(row, col)}>
                            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2.5 13.5l.7-3 7.6-7.6a1.4 1.4 0 0 1 2 0l.3.3a1.4 1.4 0 0 1 0 2l-7.6 7.6-3 .7zM9.8 3.9l2.3 2.3" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round" /></svg>
                            <input type="color" value={color} aria-label={C.cellColor(row, col)} onChange={(event) => update((current) => setCellColor(current, index, event.target.value))} />
                          </label>}
                        </div>}
                      </div>
                    );
                  })}
                </div>
                {resize && <button type="button" className={`ghost ${styles.lineAdd}`} data-line="col" aria-label={C.addColumn} title={cols >= CHART_SIDE.max ? C.gridFull(CHART_SIDE.max) : C.addColumn} disabled={cols >= CHART_SIDE.max} onClick={() => update((current) => resizeGrid(current, current.cols + 1, current.rows))}>
                  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3.5 8h9M8 3.5v9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
                </button>}
                {resize && <button type="button" className={`ghost ${styles.lineAdd}`} data-line="row" aria-label={C.addRow} title={rows >= CHART_SIDE.max ? C.gridFull(CHART_SIDE.max) : C.addRow} disabled={rows >= CHART_SIDE.max} onClick={() => update((current) => resizeGrid(current, current.cols, current.rows + 1))}>
                  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3.5 8h9M8 3.5v9" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
                </button>}
              </div>
            </div>
          ) : (
            // The labels stand outside the plane, one at each end of each axis, so nothing lies
            // over an item placed on it. The frame keeps their places when an axis is hidden.
            <div className={styles.planeFrame}>
              {AXIS_ENDS.filter((end) => state.lines[AXIS_OF[end]]).map((end) => (
                <input key={end} type="text" className={styles.axisLabel} data-end={end} value={state.axes[end]} maxLength={MAX_CHART_LABEL} aria-label={C.axisLabel[end]} placeholder={C.axisPlaceholder[end]} onChange={(event) => update((current) => setAxis(current, end, event.target.value))} />
              ))}
              <div className={styles.plane} data-plane="" data-no-horizontal={state.lines.horizontal ? undefined : ''} data-no-vertical={state.lines.vertical ? undefined : ''} role="group" aria-label={C.plane}>
                {state.points.map((point) => { const item = byId.get(point.id); return item ? <Tile key={point.id} item={item} landed={landed.of(point.id)} style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }} /> : null; })}
                {/* Where a dragged item will land: lines to both axes, drawn while one is over the plane. */}
                <span className={styles.planeGuide} aria-hidden="true" />
              </div>
            </div>
          )}

          {quiz ? <>
            <div className={styles.boardActions}>
              <button type="button" className="primary btn-sm" disabled={!placedCount} title={placedCount ? undefined : T.quizNothing} onClick={() => setScore(scoreChartQuiz(state, quiz, (id) => byId.has(id)))}>{T.quizCheck}</button>
              <button type="button" className="ghost" disabled={!placedCount} title={placedCount ? undefined : T.quizNothing} onClick={() => { update(clearChart); setScore(null); }}>{T.quizRetry}</button>
            </div>
            {/* The score keeps its place and size before it is known, so checking moves nothing. */}
            <p className={styles.score} role="status" data-score={score ? score.percent : undefined}>
              <span className="label-tag">{T.quizScoreLabel}</span>
              <strong>{score ? T.quizPercent(score.percent) : T.quizUnchecked}</strong>
              <span className="hint">{score ? C.quizDetail(score.correct, score.total) : T.quizHint}</span>
            </p>
          </> : <>
            <div className={styles.boardActions}>
              <button type="button" className="ghost" onClick={() => setSharing(true)}>{C.share}</button>
              <button type="button" className="ghost" disabled={!canMakeImage} title={canMakeImage ? undefined : C.emptyNothing} onClick={() => setImaging(true)}>{T.makeImage}</button>
              {!playing && <>
                <button type="button" className="ghost" disabled={!placedCount} title={placedCount ? undefined : C.emptyNothing} onClick={() => update(clearChart)}>{C.empty}</button>
                <button type="button" className="danger" onClick={() => { if (window.confirm(C.startOverConfirm)) { update(() => newChart(edition)); setQuery(''); setBingoMode('edit'); } }}>{C.startOver}</button>
              </>}
            </div>
            <MakerSaveNotice shared={!!shared} labels={C} />
          </>}
          {floor.spacer}
        </div>
      </section>

      {!playing && <PoolWindow items={shown} query={query} onQuery={setQuery} detached={detached} onDetached={setDetached} empty={empty} floorKey="chart-maker-pool" hint={C.hint} />}
      {!playing && <MakerViewer root={root} wasDrag={wasDrag} pool={shown} placed={placed} byId={byId} />}

      {sweep && <GameSwitchOverlay game={sweep.game} seq={sweep.seq} onDone={clearSweep} />}
      <div ref={ghost} className={styles.ghost} hidden aria-hidden="true"><span data-art /><span data-count hidden /></div>
      <div ref={mark} className={styles.mark} hidden aria-hidden="true" />

      {imaging && <ChartShareImage state={state} byId={byId} showBingoMarks={playing} onClose={() => setImaging(false)} />}
      {sharing && (
        <ShareLinkDialog title={C.shareDialog} param={CHART_PARAM} note={T.shareNote} onClose={() => setSharing(false)}
          modes={(state.kind === 'grid' ? ['full', 'template', 'quiz'] as const : ['full', 'template'] as const).map((mode) => ({ id: mode, ...C.shareModes[mode], needsItems: mode !== 'template' && !bingo }))}
          hasItems={placedCount > 0} encode={(mode) => encodeChart(state, mode as ChartShareMode)} />
      )}
    </div>
  );
}

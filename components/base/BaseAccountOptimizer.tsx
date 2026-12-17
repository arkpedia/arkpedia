import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import SegmentedControl from '@/components/ui/SegmentedControl';
import StyledSelect from '@/components/ui/StyledSelect';
import NumberInput from '@/components/ui/NumberInput';
import InfoPopover from '@/components/ui/InfoPopover';
import Image from '@/components/content/ContentImage';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import type { FacilityDef } from '@/lib/base/baseTypes';
import type { AccountRecord } from '@/lib/account/accountStore';
import { ownedBaseRoster } from '@/lib/base/optimizerRoster';
import type { AccountOptimizerInput, AccountOptimizerResult, LayoutRecommendation } from '@/lib/base/accountOptimizer';
import type { SimulationBase } from '@/lib/base/baseSimulation';
import { getFacilities } from '@/lib/base/baseConfig';
import { rotationClock } from '@/lib/base/baseRotationPlan';
import { uniqueNotes, noteId, type BaseNote } from '@/lib/base/note';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { slot, withSlots } from '@/components/pulls/withSlots';
import styles from './BaseAccountOptimizer.module.css';
import { BASE_TEXT } from './strings';
import { useBaseNote, useFacilityName } from './useBaseText';
import { useLayoutName } from './useLayoutName';
import { useFresh } from '@/lib/ui/useFresh';

/** What stopped a search: the optimizer's own note, its other error's text, or the page's own message. */
type OptimizerError = { line: BaseNote } | { text: string } | { key: 'optimizer.timeLimit' | 'optimizer.failed' | 'optimizer.stopped' | 'optimizer.cantStart' | 'optimizer.saveFailed' };

const whole = (value: number) => Math.round(value).toLocaleString();
// Two results per browser page session; reopening the modal need not repeat a search.
const cachedResults = new Map<string, AccountOptimizerResult>();
export default function BaseAccountOptimizer({ account, base, loginInterval, onInterval, onApply }: {
  account: AccountRecord | null; base: Omit<SimulationBase, 'facilities'>;
  loginInterval: number; onInterval: (hours: number) => void;
  onApply: (recommendation: LayoutRecommendation, startHour: number, externalGold: number) => boolean;
}) {
  const [objective, setObjective] = useState<AccountOptimizerInput['objective']>('balanced');
  const [externalGold, setExternalGold] = useState(0);
  const [compareLayouts, setCompareLayouts] = useState(true);
  const [startHour, setStartHour] = useState(8);
  const [running, setRunning] = useState(false);
  const t = useSiteText(BASE_TEXT), word = useBaseNote(), facilityName = useFacilityName(), layoutName = useLayoutName();
  const [progress, setProgress] = useState<{ done: number; total: number; layout: string | null }>({ done: 0, total: 0, layout: null });
  const [error, setError] = useState<OptimizerError | null>(null);
  const [result, setResult] = useState<{ key: string; value: AccountOptimizerResult } | null>(null);
  const [selected, setSelected] = useState('');
  const [selectedShift, setSelectedShift] = useState(0);
  const [saved, setSaved] = useState(false);
  const worker = useRef<Worker | null>(null);
  const deadline = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cache = useRef(cachedResults);
  const byName = useMemo(() => new Map(base.operators.map(op => [op.name, op])), [base.operators]);
  const owned = useMemo(() => account ? ownedBaseRoster(account, new Set(base.operators.map(o => o.name))) : { roster: {}, assumed: [] }, [account, base.operators]);
  const input: AccountOptimizerInput = { base, roster: owned.roster, snapshot: account?.base, loginInterval, objective, externalGold, compareLayouts };
  // Includes the selected account and release data, so switching account or inputs
  // cannot apply a result produced from an earlier import or content release.
  const key = JSON.stringify(input, (_name, value) => value instanceof Set ? [...value].sort() : value);
  useEffect(() => {
    worker.current?.terminate(); worker.current = null;
    if (deadline.current) clearTimeout(deadline.current);
    setRunning(false); setSaved(false); setError(null);
    return () => { worker.current?.terminate(); worker.current = null; if (deadline.current) clearTimeout(deadline.current); };
  }, [key]);
  const current = result?.key === key ? result.value : null;
  const recommendation = current?.recommendations.find(r => r.id === selected) ?? current?.recommendations[0];
  const facilities = recommendation ? getFacilities(recommendation.spots, recommendation.levels) : [];
  const shiftStaff = recommendation?.plan.shifts[selectedShift].assignments ?? {};
  /* Who each room gains, as a search's result lands or the shift or layout changes: only they
     deploy (styles/core/motion.css), and their mark comes off once it has played, so the
     support teams' fold opened again later plays nothing. */
  const deploying = useFresh(Object.fromEntries(Object.entries(shiftStaff).flatMap(([room, slots]) => slots.flatMap(slot => slot ? [[`${room}:${slot.operatorName}`, 1]] : []))), true, 700);
  const resting = facilities.filter(f => f.kind === 'dormitory').reduce((n, f) => n + (shiftStaff[f.id]?.filter(Boolean).length ?? 0), 0);
  const placed = new Set(Object.values(shiftStaff).flatMap(slots => slots.flatMap(slot => slot ? [slot.operatorName] : []))).size;
  const buildingCounts: Record<string, number> = {};
  const names = Object.fromEntries(facilities.filter(f => f.capacity).map(f => {
    buildingCounts[f.kind] = (buildingCounts[f.kind] ?? 0) + 1;
    return [f.id, facilityName(`${f.label}${['tradingPost', 'factory', 'powerPlant', 'dormitory'].includes(f.kind) ? ` ${buildingCounts[f.kind]}` : ''}`, f.kind)];
  }));

  function run() {
    if (!account || worker.current) return;
    const cached = cache.current.get(key);
    if (cached) { setResult({ key, value: cached }); setSelected(cached.recommendations[0]?.id ?? ''); setSelectedShift(0); setSaved(false); setError(null); return; }
    setRunning(true); setError(null); setSaved(false); setProgress({ done: 0, total: 0, layout: null });
    try {
      const w = new Worker(new URL('../../lib/base/accountOptimizer.worker.ts', import.meta.url));
      worker.current = w;
      deadline.current = setTimeout(() => {
        if (worker.current !== w) return;
        w.terminate(); worker.current = null; setRunning(false);
        setError({ key: 'optimizer.timeLimit' });
      }, 10 * 60 * 1000);
      w.onmessage = (event: MessageEvent<{ progress?: typeof progress; result?: AccountOptimizerResult; error?: { line: BaseNote | null } | { text: string } }>) => {
        if (worker.current !== w) return;
        if (event.data.progress) { setProgress(event.data.progress); return; }
        if (deadline.current) clearTimeout(deadline.current);
        setRunning(false); w.terminate(); worker.current = null;
        if (event.data.result) {
          if (cache.current.size >= 2) cache.current.delete(cache.current.keys().next().value!);
          cache.current.set(key, event.data.result);
          setResult({ key, value: event.data.result }); setSelected(event.data.result.recommendations[0]?.id ?? ''); setSelectedShift(0);
        }
        else { const failed = event.data.error; setError(failed && 'text' in failed ? failed : failed?.line ? { line: failed.line } : { key: 'optimizer.failed' }); }
      };
      w.onerror = () => { if (worker.current !== w) return; if (deadline.current) clearTimeout(deadline.current); setRunning(false); setError({ key: 'optimizer.stopped' }); w.terminate(); worker.current = null; };
      w.postMessage(input);
    } catch { worker.current?.terminate(); worker.current = null; if (deadline.current) clearTimeout(deadline.current); setRunning(false); setError({ key: 'optimizer.cantStart' }); }
  }

  /* Each operator a room gains deploys (deploying, above): every portrait as a search's result
     lands, room after room (--room-i); on a shift switch only those new to a room, while the
     ones who stay hold still. */
  function roomTile(room: FacilityDef, index: number) {
    const staff = recommendation!.plan.shifts[selectedShift].assignments[room.id]?.filter(s => !!s) ?? [];
    const product = recommendation!.products[room.id];
    return <section key={room.id} className={`base-room-surface base-overview-${room.kind} ${styles.room}${staff.length > 3 ? ` ${styles.wideRoom}` : ''}`} style={{ '--room-i': index } as CSSProperties} aria-label={t('optimizer.roomLabel', { room: names[room.id], level: room.level })}>
      <div className={styles.roomHeading}><strong className="base-room-surface-label">{names[room.id]}</strong><span>{t('overview.level', { level: room.level })}</span></div>
      <span className={styles.roomProduct}>{t(product === 'Precious Metals' ? 'optimizer.output.gold' : product === 'Battle Records' ? 'optimizer.output.exp' : room.kind === 'tradingPost' ? 'optimizer.output.lmd' : room.kind === 'dormitory' ? 'optimizer.output.resting' : room.kind === 'powerPlant' ? 'optimizer.output.power' : 'optimizer.output.support')}</span>
      {staff.length ? <ul className={styles.portraits} style={{ gridTemplateColumns: `repeat(${staff.length}, minmax(0, 1fr))` }}>{staff.map(slot => {
        const op = byName.get(slot.operatorName);
        const progress = t('optimizer.progress', { elite: slot.eliteLevel === 'Elite 2' ? 'E2' : slot.eliteLevel === 'Elite 1' ? 'E1' : 'E0', level: slot.level ?? '' });
        return <li key={slot.operatorName} data-base-deploy={deploying.mark(`${room.id}:${slot.operatorName}`)} title={t('optimizer.operatorTitle', { name: slot.operatorName, progress })}>
          {op && <Image src={getOperatorIconPath(op)} alt="" width={44} height={44} sizes="44px" decoding="async" />}
          <span className={styles.operatorName}>{slot.operatorName}</span><span className={styles.operatorLevel}>{progress}</span>
        </li>;
      })}</ul> : <p className="hint">{t('optimizer.noWorkers')}</p>}
    </section>;
  }

  return <div className={styles.workspace}>
    <p className="hint">{t('optimizer.beta')}</p>
    {!account && <p className="sub">{withSlots(t('optimizer.importFirst', { link: slot('link') }), { link: <Link href="/account">{t('optimizer.importLink')}</Link> })}</p>}
    <div className={styles.controls}>
      <div><span className="label-tag">{t('optimizer.logins')}</span><SegmentedControl label={t('optimizer.loginsLabel')} value={loginInterval} onChange={onInterval} options={[24, 12, 8, 6].map(h => ({ value: h, label: t('optimizer.times', { times: 24 / h }), ariaLabel: t('optimizer.timesLabel', { times: 24 / h, hours: h }) }))} /></div>
      <label>{t('optimizer.priority')}<StyledSelect label={t('optimizer.priorityLabel')} value={objective} onChange={v => setObjective(v as typeof objective)} options={(['balanced', 'lmd', 'exp'] as const).map(value => ({ value, label: t(`optimizer.priority.${value}`) }))} /></label>
      <label>{t('optimizer.firstLogin')}<StyledSelect label={t('optimizer.firstLoginLabel')} value={String(startHour)} onChange={v => { setStartHour(Number(v)); setSaved(false); }} options={Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: t('rotation.hour', { hour: String(h).padStart(2, '0') }) }))} /></label>
    </div>
    <div className={styles.actions}>
      <label className="check"><input type="checkbox" checked={compareLayouts} onChange={e => setCompareLayouts(e.target.checked)} disabled={!account?.base} />{t('optimizer.compare')}</label>
      <button type="button" className="primary btn-sm" disabled={!account || running || !Object.keys(owned.roster).length} onClick={run}>{running ? t('optimizer.running') : t('optimizer.run')}</button>
      {running && <button type="button" className="ghost" onClick={() => { worker.current?.terminate(); worker.current = null; if (deadline.current) clearTimeout(deadline.current); setRunning(false); }}>{t('optimizer.cancel')}</button>}
    </div>
    <div className={styles.actions}>
      <label className={styles.gold}>{t('optimizer.outsideGold')}<NumberInput className="number-input" aria-label={t('optimizer.outsideGoldLabel')} min={0} max={1000} step="0.1" value={externalGold} onChange={e => setExternalGold(Number(e.target.value))} /></label>
      <InfoPopover label={t('optimizer.assumptions')}>
        <p>{t('optimizer.assumptions.logins', { hours: loginInterval })}</p>
        <p>{t('optimizer.assumptions.sum')}</p>
        <p>{t('optimizer.assumptions.estimate')}</p>
        <p><a href="https://docs.google.com/spreadsheets/d/1at6UTVRJXpiDlo7JucaQZdVQCSOZhAgN5jo4ZDFEWhk/edit?gid=2051144322#gid=2051144322" target="_blank" rel="noreferrer">{t('optimizer.assumptions.reference')}</a></p>
      </InfoPopover>
    </div>
    {owned.assumed.length > 0 && <p className="hint">{t('optimizer.assumed', { count: owned.assumed.length })}</p>}
    {running && <div role="status" aria-live="polite"><progress max={progress.total || 1} value={progress.done} /> {progress.total ? t('optimizer.progressCount', { done: progress.done, total: progress.total, layout: progress.layout ? layoutName(progress.layout) : t('optimizer.progressDone') }) : t('optimizer.preparing')}<span className={styles.localNote}>{t('optimizer.local')}</span></div>}
    {error && <p role="alert">{'line' in error ? word(error.line) : 'text' in error ? error.text : t(error.key)}</p>}
    {result && !current && !running && <p role="status">{t('optimizer.stale')}</p>}
    {current && !running && <>
      {!recommendation ? <p role="status">{t('optimizer.none')}</p> : <>
        <div className={styles.resultHeader}>
          <div><span className="label-tag">{t('optimizer.best')}</span><h3>{layoutName(recommendation.id)}</h3></div>
          {current.recommendations.length > 1 && <StyledSelect label={t('optimizer.recommendedLayout')} value={recommendation.id} onChange={id => { setSelected(id); setSelectedShift(0); setSaved(false); }} options={current.recommendations.map((r, i) => ({ value: r.id, label: i === 0 ? t('optimizer.recommendedOption', { layout: layoutName(r.id) }) : layoutName(r.id) }))} />}
          <button type="button" className="primary btn-sm" disabled={saved} onClick={() => { setError(null); if (onApply(recommendation, startHour, externalGold)) setSaved(true); else setError({ key: 'optimizer.saveFailed' }); }}>{saved ? t('optimizer.active') : t('optimizer.use')}</button>
        </div>
        <dl className={styles.yields} aria-label={t('optimizer.yields')}>
          <div><dt>{t('optimizer.lmdPerDay')}</dt><dd>{whole(recommendation.output.lmd)}</dd></div>
          <div><dt>{t('optimizer.expPerDay')}</dt><dd>{whole(recommendation.output.exp)}</dd></div>
          <div><dt>{t('optimizer.goldPerDay')}</dt><dd>{recommendation.output.goldMade.toFixed(1)}</dd></div>
        </dl>
        <div className={styles.planFacts}><span>{withSlots(t('optimizer.changeEvery', { hours: slot('hours') }), { hours: <strong>{t('optimizer.hours', { hours: recommendation.plan.stepHours })}</strong> })}</span><span>{withSlots(t('optimizer.factories', { split: slot('split') }), { split: <strong>{t('optimizer.factorySplit', { gold: Object.values(recommendation.products).filter(v => v === 'Precious Metals').length, exp: Object.values(recommendation.products).filter(v => v === 'Battle Records').length })}</strong> })}</span><span>{withSlots(t('optimizer.cycle', { hours: slot('hours') }), { hours: <strong>{t('optimizer.hours', { hours: recommendation.plan.simulation.cycleHours })}</strong> })}</span><span>{t('optimizer.staffing', { working: placed - resting, resting, unassigned: Object.keys(owned.roster).length - placed })}</span>{recommendation.output.lmd + 0.1 < recommendation.plan.simulation.perDay.lmd && <span>{t('optimizer.goldLimited')}</span>}</div>
        {current.recommendations.length > 1 && <details><summary>{t('optimizer.compareLayouts')}</summary><div className={styles.tableScroll}><table className={styles.table} aria-label={t('optimizer.layoutsTable')}><thead><tr><th>{t('optimizer.layout')}</th><th>{t('optimizer.lmdPerDay')}</th><th>{t('optimizer.expPerDay')}</th></tr></thead><tbody>
          {current.recommendations.map((r, i) => <tr key={r.id}><th><button type="button" className="filter-chip" aria-pressed={recommendation.id === r.id} onClick={() => { setSelected(r.id); setSelectedShift(0); setSaved(false); }}>{layoutName(r.id)}</button>{i === 0 && <span className={styles.best}>{t('optimizer.recommended')}</span>}</th><td>{whole(r.output.lmd)}</td><td>{whole(r.output.exp)}</td></tr>)}
        </tbody></table></div></details>}
        <div className={styles.shiftToolbar}><SegmentedControl label={t('optimizer.shift')} value={selectedShift} onChange={setSelectedShift} options={recommendation.plan.shifts.map((_, index) => ({ value: index, label: t('optimizer.shiftN', { n: index + 1 }), title: rotationClock(startHour, index * recommendation.plan.stepHours) }))} /><h3>{rotationClock(startHour, selectedShift * recommendation.plan.stepHours)} → {rotationClock(startHour, (selectedShift + 1) * recommendation.plan.stepHours)}</h3></div>
        <div className={styles.roomGrid} aria-label={t('optimizer.productionTeams')}>{facilities.filter(f => ['tradingPost', 'factory', 'powerPlant'].includes(f.kind) && f.capacity).map(roomTile)}</div>
        <details open><summary>{t('optimizer.supportTeams')}</summary><div className={styles.roomGrid} aria-label={t('optimizer.supportTeams')}>{facilities.filter(f => !['tradingPost', 'factory', 'powerPlant'].includes(f.kind) && recommendation.plan.shifts[selectedShift].assignments[f.id]?.some(Boolean)).map(roomTile)}</div></details>
        <div className={styles.actions}><span>{t('optimizer.goldBalance')}</span><InfoPopover label={t('optimizer.goldBalance')}><p>{t(recommendation.output.lmd + 0.1 < recommendation.plan.simulation.perDay.lmd ? 'optimizer.goldShort' : 'optimizer.goldCovered', { gold: recommendation.plan.simulation.perDay.goldSold.toFixed(1) })}</p><p>{t('optimizer.saving')}</p></InfoPopover></div>
        <details><summary>{t('optimizer.searchDetails')}</summary><p>{t('optimizer.searched', { searched: current.searched, rejected: current.rejected })}</p><ul>{uniqueNotes([...recommendation.plan.notes, ...recommendation.plan.simulation.warnings, ...recommendation.plan.simulation.caveats]).map(line => <li key={noteId(line)}>{word(line)}</li>)}</ul></details>
      </>}
    </>}
  </div>;
}

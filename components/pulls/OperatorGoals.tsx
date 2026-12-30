import { bannerDisplayName } from '@/lib/gacha/bannerDisplayName';
import StyledSelect from '@/components/ui/StyledSelect';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import { SectionHelp } from './SectionHelp';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { BannerGoal } from '@/lib/pulls/plan';
import { formatChance, selectedRules, type BannerOdds, type OddsErrorKind, type OddsRequest, type OddsResult, type OddsOperator } from '@/lib/pulls/probability';
import { ContentImg } from '@/components/content/ContentImage';
import { formatNumber } from '@/lib/pulls/format';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { PULLS_TEXT } from './strings';

/** The failures another run can cure; the rest are answers about the plan itself. */
const RETRYABLE = new Set(['unknown', 'crashed', 'notStarted']);

export function OperatorGoals({ rules, goal, onChange, children, inactive = false }: { children: ReactNode; inactive?: boolean; rules?: BannerOdds; goal: BannerGoal; onChange: (goal: BannerGoal) => void }) {
  const text = useSiteText(PULLS_TEXT);
  /* `error`: the worker's kind (OddsErrorKind), 'crashed' when the worker failed, 'notStarted' when it could not start. */
  const [response, setResponse] = useState<{ key: string; result?: OddsResult; error?: OddsErrorKind | 'crashed' | 'notStarted' } | null>(null);
  const [retry, setRetry] = useState(0);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const request = useMemo<OddsRequest | null>(() => !inactive && rules && goal.targets?.length ? { rules, pulls: goal.pulls, targets: goal.targets, spark: goal.includeSpark ?? false, roster: goal.rateUpRoster } : null, [inactive, rules, goal.pulls, goal.targets, goal.includeSpark, goal.rateUpRoster]);
  const key = JSON.stringify(request);
  useEffect(() => {
    if (!request) return;
    let worker: Worker | undefined;
    const timer = window.setTimeout(() => {
      try {
        worker = new Worker(new URL('../../lib/pulls/probability.worker.ts', import.meta.url));
        worker.onmessage = event => { setResponse({ key, ...event.data }); worker?.terminate(); };
        worker.onerror = () => { setResponse({ key, error: 'crashed' }); worker?.terminate(); };
        worker.postMessage(request);
      } catch { setResponse({ key, error: 'notStarted' }); }
    }, 300);
    return () => { clearTimeout(timer); worker?.terminate(); };
  }, [key, request, retry]);
  if (!rules) return <>{children}<p className="hint">{text('goals.noRules')}</p></>;
  const targets = goal.targets || [];
  const roster = goal.rateUpRoster || [];
  let available = rules.operators;
  let rosterError = false;
  if (rules.type === 'orienteering') {
    try { available = selectedRules({ rules, pulls: goal.pulls, targets, spark: false, roster }).operators; }
    catch { available = []; rosterError = true; }
  }
  const result = response?.key === key ? response.result : undefined;
  const error = response?.key === key ? response.error : undefined;
  const method = result && (result.method === 'simulation'
    ? text('goals.estimated', { pulls: formatNumber(goal.pulls), runs: formatNumber(result.samples) })
    : text('goals.calculated', { pulls: formatNumber(goal.pulls) }));
  const toggle = (name: string) => onChange({ ...goal, targets: targets.some(t => t.name === name) ? targets.filter(t => t.name !== name) : [...targets, { name, copies: 1 }] });
  const chip = (op: OddsOperator, selection: string[], onClick: () => void, disabled = false) => <button key={op.name} type="button" className="btn-bare pulls-operator-choice" aria-pressed={selection.includes(op.name)} onClick={onClick} disabled={disabled}>
    {op.icon && <ContentImg src={op.icon} alt="" width="42" height="42" />}
    <span><b>{op.name}</b><small><Rarity n={rarityLevel(op.rarity)} />{op.spark ? ` · ${text('goals.sparkTokens', { count: op.spark })}` : ''}</small></span>
  </button>;
  const goalChip = (op: OddsOperator) => {
    const target = targets.find(t => t.name === op.name);
    return <div key={op.name} className="pulls-operator-option" data-selected={!!target}>
      {chip(op, targets.map(t => t.name), () => toggle(op.name))}
      {target && <div className="pulls-operator-count">
        <StyledSelect label={text('goals.copies', { operator: op.name })} menuMinWidth={72} value={String(target.copies)}
          onChange={value => onChange({ ...goal, targets: targets.map(t => t.name === op.name ? { ...t, copies: Number(value) } : t) })}
          options={[1, 2, 3, 4, 5, 6].map(n => ({ value: String(n), label: String(n) }))} />
      </div>}
    </div>;
  };
  return <section className="pulls-operator-goals" aria-label={text('goals.for', { banner: bannerDisplayName(goal.banner) })}>
    <div className="pulls-goals-heading"><h3>{text('goals.title')}</h3>    <SectionHelp title={text('goals.helpTitle', { banner: bannerDisplayName(goal.banner).replace(/^\[[^\]]*\]\s*/, '') })} links={[{label: text('goals.linkBudget'), selector: `input[data-pull-budget=${JSON.stringify(goal.banner)}]`}]}>
      <ol><li>{rules.type === 'orienteering' ? text('goals.help.stepOrienteering') : text('goals.help.step')}</li><li>{text('goals.help.copies')}</li><li>{text('goals.help.budget')}</li></ol>
      <p>{text('goals.help.rows')}</p>
      {rules.type === 'limited' && <p>{text('goals.help.limitedSpark', { operator: rules.bonus ?? '' })}</p>}
      <details className="pulls-help-rules"><summary>{text('goals.help.rules')}</summary>
      <p>{text('goals.help.method')}</p>

      <p className="hint">{text('goals.help.assumes')}</p>
      <p className="hint">{text('goals.help.pity')}</p>
      {rules.type === 'single' && <p className="hint">{text('goals.help.single')}</p>}
      {rules.type === 'crossover' && <p className="hint">{text('goals.help.crossover')}</p>}
      {rules.type === 'orienteering' && <p className="hint">{text('goals.help.orienteering')}</p>}
      {rules.type === 'limited' && <><p className="hint">{text('goals.help.limited')}</p><p className="hint">{text('goals.help.limitedRoster')}</p><details><summary>{text('goals.help.ordinaryPool', { count: rules.ordinarySix?.length ?? '' })}</summary><p className="hint">{rules.ordinarySix?.join(' · ')}</p></details></>}
      <p className="hint">{!/_JP_|_KR_/.test(rules.id) && text('goals.help.cnRules')} {rules.sources.map((source, i) => <a key={source} href={source} target="_blank" rel="noreferrer">{i ? text('goals.help.officialRulesNumbered', { number: i + 1 }) : text('goals.help.officialRules')}</a>)}</p>
      </details>
    </SectionHelp></div>
    <div className="pulls-goals-layout">
    <div className="pulls-goals-inputs">
    {rules.type === 'orienteering' && <details className="pulls-odds-details" open={available.length === 0 ? true : undefined}>
      <summary>{text('goals.roster', { count: roster.length })}</summary>
      {[6, 5].map(rarity => <div key={rarity}><p className="hint"><Rarity n={rarityLevel(rarity)} /> · {text('goals.rosterSelected', { count: rules.operators.filter(op => op.rarity === rarity && roster.includes(op.name)).length })}</p><div className="pulls-operator-choices">{rules.operators.filter(op => op.rarity === rarity).map(op => chip(op, roster, () => {
        const next = roster.includes(op.name) ? roster.filter(n => n !== op.name) : [...roster, op.name];
        onChange({ ...goal, rateUpRoster: next, targets: targets.filter(t => next.includes(t.name)) });
      }, !roster.includes(op.name) && rules.operators.filter(o => o.rarity === rarity && roster.includes(o.name)).length >= 3))}</div></div>)}
    </details>}
    {rosterError ? <p className="hint">{text('goals.rosterNeeded')}</p> : <>
      <div className="pulls-operator-choices pulls-goal-choices">{available.filter(op => op.kind === 'featured').map(goalChip)}</div>
      {available.some(op => op.kind === 'returning') && <details className="pulls-odds-details"><summary>{text('goals.returning')}</summary><div className="pulls-operator-choices pulls-goal-choices">{available.filter(op => op.kind === 'returning').map(goalChip)}</div></details>}
    </>}
    {rules.type === 'limited' && <label className="check pulls-ticket-used"><input type="checkbox" checked={goal.includeSpark ?? false} onChange={event => onChange({ ...goal, includeSpark: event.target.checked })} />{text('goals.includeSpark')}</label>}
    </div>
    <div className="pulls-goals-outcome">
    {children}
    {inactive ? null : targets.length > 0 ? (
      <div className="pulls-odds-result" aria-live="polite" aria-busy={!result && !error}>
        {/* The rows stay in place while a changed plan is worked out: an open list must not close up and grow back. */}
        {error ? <p className="pulls-plan-warning pulls-odds-error">{text(`odds.error.${error}`)}
          {RETRYABLE.has(error) && <button type="button" className="ghost btn-sm" onClick={() => setRetry(n => n + 1)}>{text('goals.retry')}</button>}</p> : <>
          <div className="pulls-odds-headline"><span>{targets.length > 1 ? text('goals.allGoals') : text('goals.goalChance')}<small>{method ?? text('goals.calculating')}</small></span><strong>{result ? formatChance(result.all) : '…'}</strong></div>
          {result?.method === 'simulation' && <p className="hint pulls-note">{method}</p>}
          <details className="pulls-odds-details pulls-copy-details" open={detailsOpen} onToggle={event => setDetailsOpen(event.currentTarget.open)}>
          <summary>{goal.includeSpark && rules.type === 'limited' ? text('goals.chancePrioritised') : text('goals.chancePerOperator')}</summary>
          <p className="hint pulls-note">{goal.includeSpark && rules.type === 'limited' ? text('goals.noteSpark') : text('goals.note')}</p>
          {targets.map((target, i) => <div className="pulls-copy-row" key={target.name}><b>{target.name}</b><dl>{[0, 1, 2, 3, 4, 5].map(j => <div key={j}><dt>{text('goals.copyCount', { count: j + 1 })}</dt><dd>{result ? formatChance(result.copies[i][j]) : '…'}</dd></div>)}</dl></div>)}
          </details>
        </>}
      </div>
    ) : <div className="pulls-odds-empty">{text('goals.empty')}</div>}
    </div>
    </div>
  </section>;
}

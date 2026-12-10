import Image from '@/components/content/ContentImage';
import { useMemo, useState } from 'react';
import { getClassIconPath } from '@/lib/operators/classBranchIcons';
import SegmentedControl from '@/components/ui/SegmentedControl';
import SearchInput from '@/components/ui/SearchInput';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { STAGES_TEXT } from './strings';

/**
 * The squad bar the game puts under a battle, for putting an operator on a tile and
 * seeing the ground it covers.
 *
 * Data is public/operator-deploy.json, written by scripts/build/build-operator-deploy.mjs and
 * fetched when the bar first opens rather than bundled -- see that script for why.
 *
 * Ranges and DP for now: placing an operator spends its cost (StageDetailPanel keeps the
 * ledger), but there is no combat and no blocking. It answers "what would this operator cover from
 * there", which is the question a map is usually open for.
 */
export interface DeployPhase {
  cost: number | null;
  range: string;
}
export interface DeployOperator {
  id: string;
  name: string;
  rarity: number;
  cls: string;
  /** Resolved against the files on disk at build time -- see the build script for the
   *  two reasons deriving it from the name does not work. Null if there is no art. */
  icon: string | null;
  /** melee stands on ground, ranged on high ground -- the game's own rule. */
  reach: 'melee' | 'ranged';
  phases: DeployPhase[];
  /** Folded name plus alter aliases; see the build script. */
  q: string;
}
export interface DeployData {
  ranges: Record<string, [number, number][]>;
  operators: DeployOperator[];
}

/** Which promotion the bar is set to. Index into an operator's phases. */
export const ELITE_LABELS = ['E0', 'E1', 'E2'];

/** The phase an operator is at for the chosen elite, clamped to what it HAS. */
export function phaseAt(op: DeployOperator, elite: number): DeployPhase {
  return op.phases[Math.min(elite, op.phases.length - 1)];
}

/**
 * Every whitespace-separated word of the query has to appear somewhere in the
 * operator's folded terms. Word-wise rather than whole-string, so "chen alter" matches
 * a term list holding both -- and so word order does not matter.
 */
export function matchOperators(operators: DeployOperator[], query: string): DeployOperator[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return operators;
  return operators.filter((op) => words.every((word) => op.q.includes(word) || op.cls.toLowerCase().includes(word)));
}

export interface TeamDeployOverride {
  dpCost: number | null;
  elite: number;
}

export default function StageDeployBar({
  data,
  elite,
  onElite,
  armed,
  onArm,
  placedCount,
  dp,
  teamOperators,
  onClear,
  onDragStart,
}: {
  data: DeployData | null;
  elite: number;
  onElite: (elite: number) => void;
  armed: DeployOperator | null;
  onArm: (op: DeployOperator | null) => void;
  placedCount: number;
  /** The DP to spend right now; null on a stage that states none, where nothing is charged. */
  dp: number | null;
  /** Optional CCB/HCM Operator Team members with contract-modified DP cost and promotion. */
  teamOperators?: ReadonlyMap<string, TeamDeployOverride>;
  onClear: () => void;
  onDragStart: (op: DeployOperator, x: number, y: number) => void;
}) {
  const t = useSiteText(STAGES_TEXT);
  const [query, setQuery] = useState('');
  const hasTeam = Boolean(teamOperators && teamOperators.size > 0);
  const [scope, setScope] = useState<'team' | 'all'>('team');
  const effectiveScope = hasTeam ? scope : 'all';
  const shown = useMemo(() => {
    const all = data?.operators || [];
    const base = effectiveScope === 'team' && teamOperators
      ? all.filter((op) => teamOperators.has(op.name))
      : all;
    return matchOperators(base, query);
  }, [data, query, effectiveScope, teamOperators]);

  return (
    <div className="stage-deploy">
      <div className="stage-deploy-head">
        {hasTeam && teamOperators && (
          <SegmentedControl<'team' | 'all'>
            className="stage-deploy-elite"
            label={t('deploy.pool')}
            value={effectiveScope}
            onChange={setScope}
            options={[
              { value: 'team', label: t('deploy.team', { count: teamOperators.size }) },
              { value: 'all', label: t('deploy.all') },
            ]}
          />
        )}
        {/* Shown when browsing the full roster; Team operators use their Operator Team promotion. */}
        {effectiveScope === 'all' && (
          <SegmentedControl
            className="stage-deploy-elite"
            label={t('deploy.promotion')}
            value={elite}
            onChange={onElite}
            options={ELITE_LABELS.map((label, i) => ({ value: i, label }))}
          />
        )}
        <SearchInput
          className="stage-deploy-search"
          label={t('deploy.search')}
          placeholder={t('deploy.searchPlaceholder')}
          value={query}
          onChange={setQuery}
        />
        <span className={`stage-deploy-status${armed ? ' live' : ''}`}>
          {armed
            ? t('deploy.armed', { name: armed.name })
            : effectiveScope === 'team'
              ? t('deploy.teamHint')
              : data
                ? t('deploy.count', { count: shown.length })
                : t('deploy.loading')}
        </span>
        {placedCount > 0 && (
          <button
            type="button"
            className="ghost btn-sm stage-deploy-clear"
            onClick={onClear}
          >
            {t('deploy.clear', { count: placedCount })}
          </button>
        )}
      </div>
      {/* Full-width portrait strip; scrolls horizontally only when operators overflow. */}
      <div className="stage-deploy-row sidescroll" role="group" aria-label={t('deploy.operators')}>
        {!data && <span className="stage-deploy-note">{t('deploy.loadingNote')}</span>}
        {data && !shown.length && <span className="stage-deploy-note">{t('deploy.noMatch')}</span>}
        {shown.map((op) => {
          const override = teamOperators?.get(op.name);
          const opElite = override ? override.elite : elite;
          const opCost = override?.dpCost ?? phaseAt(op, opElite).cost;
          return (
            <OperatorTile
              key={op.id}
              op={op}
              elite={opElite}
              costOverride={opCost}
              armed={armed?.id === op.id}
              short={dp != null && (opCost ?? 0) > dp}
              onArm={() => onArm(armed?.id === op.id ? null : op)}
              onDragStart={onDragStart}
            />
          );
        })}
      </div>
    </div>
  );
}

function OperatorTile({
  op,
  elite,
  costOverride,
  armed,
  short,
  onArm,
  onDragStart,
}: {
  op: DeployOperator;
  elite: number;
  costOverride?: number | null;
  armed: boolean;
  /** Costs more DP than there is: dimmed as in game, and the map refuses the drop. */
  short: boolean;
  onArm: () => void;
  onDragStart: (op: DeployOperator, x: number, y: number) => void;
}) {
  const t = useSiteText(STAGES_TEXT);
  const phase = phaseAt(op, elite);
  const cost = costOverride ?? phase.cost;
  const classIcon = getClassIconPath(op.cls);
  return (
    <button
      type="button"
      className={`btn-bare stage-deploy-op r${op.rarity}${armed ? ' armed' : ''}${short ? ' short' : ''}`}
      aria-pressed={armed}
      /* Press and drag to the map, the way the game does it. The click below stays --
         it is the same journey for a keyboard, which cannot drag anything. */
      onPointerDown={(e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        // Stops the browser starting its OWN drag of the portrait, which takes the
        // pointer away: pointermove goes quiet and the pointerup never arrives.
        e.preventDefault();
        onDragStart(op, e.clientX, e.clientY);
      }}
      onClick={onArm}
      title={t(short ? 'deploy.tileShort' : 'deploy.tile', { name: op.name, class: op.cls, cost: String(cost), elite: ELITE_LABELS[Math.min(elite, op.phases.length - 1)] })}
    >
      {/* unoptimized: these names carry apostrophes and diacritics the image optimizer
          rejects outright, and a 44px thumbnail of an already-webp 14 kB file has
          nothing to gain from a transformation. */}
      {op.icon ? (
        <Image className="stage-deploy-op-art" src={op.icon} alt="" width={64} height={64} unoptimized draggable={false} />
      ) : (
        <span className="stage-deploy-op-art stage-deploy-op-noart" />
      )}
      {classIcon && (
        <Image className="stage-deploy-op-class" src={classIcon} alt="" width={12} height={12} unoptimized />
      )}
      {cost != null && <span className="stage-deploy-op-cost">{cost}</span>}
      <span className="stage-deploy-op-name">{op.name}</span>
    </button>
  );
}

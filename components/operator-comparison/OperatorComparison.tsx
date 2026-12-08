import Link from 'next/link';
import { useMemo, useRef, useState, type MouseEvent } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import BuildSearch from '@/components/dps/BuildSearch';
import OperatorGameIcon, { STAT_ICONS } from '@/components/operators/OperatorGameIcon';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import ScrollRow from '@/components/ui/ScrollRow';
import XButton from '@/components/ui/XButton';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import { getBranchIconPath, getClassIconPath } from '@/lib/operators/classBranchIcons';
import { operatorHref } from '@/lib/operators/operatorHref';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import type { StatKey } from '@/lib/operators/operatorStats';
import { rosterStatValue, type RosterOperator, type RosterMetadata } from '@/lib/operators/rosterSort';
import css from './OperatorComparison.module.css';

export type ComparisonOperator = Pick<RosterOperator, 'name' | 'class' | 'branch' | 'rarity' | 'portraitPending'>
  & Pick<RosterMetadata, 'stats'>;

type Preference = 'higher' | 'lower' | 'neutral';

const stats: { key: StatKey; label: string; unit?: string; preference?: Preference }[] = [
  { key: 'hp', label: 'HP' }, { key: 'atk', label: 'ATK' },
  { key: 'def', label: 'DEF' }, { key: 'res', label: 'RES' },
  { key: 'interval', label: 'Attack interval', unit: ' s' }, { key: 'dp', label: 'DP cost', preference: 'lower' },
  { key: 'block', label: 'Block count', preference: 'neutral' },
  { key: 'redeploy', label: 'Redeploy time', unit: ' s', preference: 'lower' },
];
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const signed = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const defaultQuery = { baseline: '', compare: '' };

function OperatorHeading({ operator, baseline, remove }: {
  operator: ComparisonOperator;
  baseline: boolean;
  remove: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const role = operator.branch ?? operator.class;
  const icon = getBranchIconPath(operator.branch) ?? getClassIconPath(operator.class);
  const rarity = operator.rarity ? rarityLevel(operator.rarity) : undefined;
  return <th scope="col" data-baseline={baseline || undefined} aria-label={baseline ? `${operator.name}, baseline` : operator.name}>
    <div className={css.columnActions}>
      {baseline && <span className={css.baselineBadge}>Baseline</span>}
      <XButton dense label={baseline ? 'Clear baseline' : `Remove ${operator.name} from comparison`} onClick={remove} />
    </div>
    <div className={css.operatorHeading}>
      <div className={`${css.portrait}${rarity ? ` tier-${rarity}` : ''}`} aria-hidden="true">
        <ContentImg src={getOperatorIconPath(operator)} alt="" width={52} height={52}
          onError={event => { event.currentTarget.hidden = true; }} />
      </div>
      <Link href={operatorHref(operator.name, null)} className="entity-title entity-title-xs">{operator.name}</Link>
      <div className={css.operatorMeta}>
        {rarity && <Rarity n={rarity} />}
        {role && <>
          {icon && <span aria-hidden="true"><OperatorGameIcon label={role} src={icon} size={16} /></span>}
          <span>{role}</span>
        </>}
      </div>
    </div>
  </th>;
}

function StatCell({ value, baseline, isBaseline, unit, preference, showDifferences }: {
  value?: number; baseline?: number; isBaseline: boolean; unit: string; preference: Preference; showDifferences: boolean;
}) {
  const difference = value !== undefined && baseline !== undefined && !isBaseline
    ? value - baseline : undefined;
  const comparison = !difference || preference === 'neutral' ? 'neutral'
    : (preference === 'lower' ? difference < 0 : difference > 0) ? 'better' : 'worse';
  const comparisonLabel = comparison === 'better' ? 'Better than baseline.'
    : comparison === 'worse' ? 'Worse than baseline.'
    : difference === 0 ? 'Equal to baseline.' : 'No preference for this stat.';
  return <td data-baseline={isBaseline || undefined} data-comparison={comparison}>
    <div className={css.reading}>
      {value === undefined ? <span className={css.unavailable}><span aria-hidden="true">—</span><span className="visually-hidden">Unavailable</span></span>
        : <span className={css.readingValue}>{number.format(value)}{unit}</span>}
      {difference !== undefined && <>
        <span className="visually-hidden">{comparisonLabel}</span>
        {showDifferences && <span className={css.delta}>
          <span className="visually-hidden">Difference from baseline: </span>{signed.format(difference)}{unit}
        </span>}
      </>}
    </div>
  </td>;
}

export default function OperatorComparison({ operators }: { operators: ComparisonOperator[] }) {
  const [query, update] = useQueryRecord(defaultQuery);
  const [showDifferences, setShowDifferences] = useState(false);
  const baselinePicker = useRef<HTMLDivElement>(null);
  const peerPicker = useRef<HTMLDivElement>(null);
  const roster = useMemo(() => new Map(operators.map(operator => [operator.name, operator])), [operators]);
  const choices = useMemo(() => operators.map(operator => ({
    id: operator.name, name: operator.name, rarity: operator.rarity ?? undefined,
    subclass: operator.branch ?? operator.class ?? undefined, icon: getOperatorIconPath(operator),
  })).sort((a, b) => a.name.localeCompare(b.name)), [operators]);
  const baseline = roster.get(query.baseline);
  const peers = [...new Set(query.compare.split('|'))].flatMap(name => {
    const operator = roster.get(name);
    return operator && name !== baseline?.name ? [operator] : [];
  });
  const peerNames = peers.map(operator => operator.name);
  const selected = new Set([baseline?.name, ...peerNames]);
  const columns = baseline ? [baseline, ...peers] : peers;

  function selectBaseline(name: string) {
    if (roster.has(name)) update({ baseline: name, compare: peerNames.filter(peer => peer !== name).join('|') });
  }

  function addPeer(name: string) {
    if (roster.has(name) && !selected.has(name)) update({ compare: [...peerNames, name].join('|') });
  }

  function removeOperator(name: string, isBaseline: boolean, event: MouseEvent<HTMLButtonElement>) {
    if (isBaseline) update({ baseline: '' });
    else update({ compare: peerNames.filter(peer => peer !== name).join('|') });
    if (event.detail === 0) (isBaseline ? baselinePicker : peerPicker).current?.querySelector('input')?.focus();
  }

  return <main>
    <div className={`panel ${css.pickers}`}>
      <div ref={baselinePicker} className={css.picker}>
        <p className={css.pickerLabel}>Baseline operator</p>
        <BuildSearch operators label="Baseline operator" placeholder={baseline ? 'Replace baseline…' : 'Find an operator…'}
          choices={choices} pick={selectBaseline} />
      </div>
      <div ref={peerPicker} className={css.picker}>
        <p className={css.pickerLabel}>Comparison operators</p>
        <BuildSearch operators label="Add comparison operator" placeholder="Add an operator…"
          choices={choices.filter(choice => !selected.has(choice.id))} pick={addPeer} />
      </div>
    </div>
    <section className={`panel ${css.panel}`} aria-labelledby="operator-comparison-stats">
      <div className={css.panelHeading}>
        <div>
          <h2 className="section-title" id="operator-comparison-stats">Base Stats</h2>
          <p className="hint">Max promotion and level for each operator, with no trust, potential, module or talent bonuses.</p>
        </div>
        {baseline && peers.length > 0 && <label className="check">
          <input type="checkbox" checked={showDifferences} onChange={event => setShowDifferences(event.target.checked)} />
          Show differences from baseline
        </label>}
      </div>
      {columns.length ? <>
        {!baseline && <p className={`hint ${css.emptyBaseline}`}>Choose a baseline to see stat differences.</p>}
        <ScrollRow label="Operator stats" className={css.scroll} controls persistentScrollbar>
          <table className={css.table}>
            <caption className="visually-hidden">Operator base stats and differences from the baseline</caption>
            <colgroup><col className={css.statColumn} />{columns.map(operator => <col key={operator.name} />)}</colgroup>
            <thead>
              <tr>
                <th scope="col" className={css.statHeading}>Stat</th>
                {columns.map(operator => <OperatorHeading key={operator.name} operator={operator} baseline={operator === baseline}
                  remove={event => removeOperator(operator.name, operator === baseline, event)} />)}
              </tr>
            </thead>
            <tbody>
              {stats.map(({ key, label, unit = '', preference = 'higher' }) => {
                const reference = baseline && rosterStatValue(baseline, key);
                return <tr key={key}>
                  <th scope="row"><span aria-hidden="true"><OperatorGameIcon label={STAT_ICONS[key]} size={16} /></span>{label}</th>
                  {columns.map(operator => <StatCell key={operator.name} value={rosterStatValue(operator, key)}
                    baseline={reference} isBaseline={operator === baseline} unit={unit}
                    preference={preference} showDifferences={showDifferences} />)}
                </tr>;
              })}
            </tbody>
          </table>
        </ScrollRow>
      </> : <div className={css.empty}>
        <p className={css.emptyEyebrow}>No operators selected</p>
        <p className={css.emptyCopy}>Choose a baseline and one or more comparison operators above to inspect their base stats side by side.</p>
      </div>}
    </section>
  </main>;
}

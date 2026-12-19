import CatalogueLink from '@/components/ui/CatalogueLink';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import BuildSearch from '@/components/dps/BuildSearch';
import OperatorShortcuts from '@/components/operators/OperatorShortcuts';
import OperatorGameIcon, { STAT_ICONS } from '@/components/operators/OperatorGameIcon';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import InfoPopover from '@/components/ui/InfoPopover';
import ScrollRow from '@/components/ui/ScrollRow';
import XButton from '@/components/ui/XButton';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import { getBranchIconPath, getClassIconPath } from '@/lib/operators/classBranchIcons';
import { operatorHref } from '@/lib/operators/operatorHref';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import type { StatKey } from '@/lib/operators/operatorStats';
import { rosterStatValue, type RosterOperator, type RosterMetadata } from '@/lib/operators/rosterSort';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from '@/components/operators/strings';
import css from './OperatorComparison.module.css';

export type ComparisonOperator = Pick<RosterOperator, 'name' | 'class' | 'branch' | 'rarity' | 'portraitPending'>
  & Pick<RosterMetadata, 'stats'>;

type Preference = 'higher' | 'lower' | 'neutral';

/** The rows, in order; the times are in seconds. */
const stats: { key: StatKey; seconds?: boolean; preference?: Preference }[] = [
  { key: 'hp' }, { key: 'atk' }, { key: 'def' }, { key: 'res' },
  { key: 'interval', seconds: true, preference: 'lower' }, { key: 'dp', preference: 'lower' },
  { key: 'block', preference: 'neutral' },
  { key: 'redeploy', seconds: true, preference: 'lower' },
];
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const signed = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const defaultQuery = { baseline: '', compare: '' };

function OperatorHeading({ operator, baseline, remove }: {
  operator: ComparisonOperator;
  baseline: boolean;
  remove: (event: MouseEvent<HTMLButtonElement>) => void;
}) {
  const text = useSiteText(OPERATOR_TEXT);
  const role = operator.branch ?? operator.class;
  const icon = getBranchIconPath(operator.branch) ?? getClassIconPath(operator.class);
  const rarity = operator.rarity ? rarityLevel(operator.rarity) : undefined;
  return <th scope="col" data-baseline={baseline || undefined} aria-label={baseline ? text('compare.baselineOf', { operator: operator.name }) : operator.name}>
    <div className={css.columnActions}>
      {baseline && <span className={css.baselineBadge}>{text('compare.baseline')}</span>}
      <XButton dense label={baseline ? text('compare.clear') : text('compare.remove', { operator: operator.name })} onClick={remove} />
    </div>
    <div className={css.column}>
      <div className={css.operatorHeading}>
        <div className={`${css.portrait}${rarity ? ` tier-${rarity}` : ''}`} aria-hidden="true">
          <ContentImg src={getOperatorIconPath(operator)} alt="" width={80} height={80}
            onError={event => { event.currentTarget.hidden = true; }} />
        </div>
        <div className={css.identity}>
          <CatalogueLink href={operatorHref(operator.name, null)} className="entity-title">{operator.name}</CatalogueLink>
          <div className={css.operatorMeta}>
            {rarity && <Rarity n={rarity} />}
            {role && <>
              {icon && <span aria-hidden="true"><OperatorGameIcon label={role} src={icon} size={16} /></span>}
              <span>{role}</span>
            </>}
          </div>
        </div>
      </div>
    </div>
  </th>;
}

function StatCell({ value, baseline, isBaseline, unit, preference, showDifferences, interval }: {
  value?: number; baseline?: number; isBaseline: boolean; unit: string; preference: Preference; showDifferences: boolean; interval: boolean;
}) {
  const text = useSiteText(OPERATOR_TEXT);
  const difference = value !== undefined && baseline !== undefined && !isBaseline
    ? value - baseline : undefined;
  const comparison = !difference || preference === 'neutral' ? 'neutral'
    : (preference === 'lower' ? difference < 0 : difference > 0) ? 'better' : 'worse';
  const comparisonLabel = comparison === 'better' ? text('compare.better')
    : comparison === 'worse' ? text('compare.worse')
    : difference === 0 ? text('compare.equal') : text('compare.noPreference');
  return <td data-baseline={isBaseline || undefined} data-comparison={showDifferences ? comparison : undefined}>
    <div className={css.column}>
      <div className={css.reading}>
        {value === undefined ? <span className={css.unavailable}><span aria-hidden="true">—</span><span className="visually-hidden">{text('compare.unavailable')}</span></span>
          : <span className={css.readingValue}>{number.format(value)}{unit}</span>}
        {showDifferences && difference !== undefined && <>
          <span className="visually-hidden">{comparisonLabel}</span>
          {difference !== 0 && <span className={css.delta}>
            <span className="visually-hidden">{text('compare.difference')} </span>{signed.format(difference)}{unit}
            {interval && <span className="visually-hidden"> {text(difference > 0 ? 'compare.slower' : 'compare.faster')}</span>}
          </span>}
        </>}
      </div>
    </div>
  </td>;
}

export default function OperatorComparison({ operators }: { operators: ComparisonOperator[] }) {
  const [query, update] = useQueryRecord(defaultQuery);
  const text = useSiteText(OPERATOR_TEXT);
  const [showDifferences, setShowDifferences] = useState(true);
  const baselinePicker = useRef<HTMLDivElement>(null);
  const peerPicker = useRef<HTMLDivElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const addedPeer = useRef(false);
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
    if (!roster.has(name) || selected.has(name)) return;
    addedPeer.current = true;
    update({ compare: [...peerNames, name].join('|') });
  }

  useEffect(() => {
    // Reveal only an explicit addition. Deep links still open at the first
    // peer, and the picker keeps focus and its vertical position.
    if (!addedPeer.current) return;
    addedPeer.current = false;
    const row = table.current?.parentElement;
    if (row) row.scrollLeft = row.scrollWidth;
  }, [query.compare]);

  function removeOperator(name: string, isBaseline: boolean, event: MouseEvent<HTMLButtonElement>) {
    if (isBaseline) update({ baseline: '' });
    else update({ compare: peerNames.filter(peer => peer !== name).join('|') });
    if (event.detail === 0) (isBaseline ? baselinePicker : peerPicker).current?.querySelector('input')?.focus();
  }

  return <main>
    <div className={css.pickers}>
      <div ref={baselinePicker} className={css.picker}>
        <p className={css.pickerLabel}>{text('compare.baselineOperator')}</p>
        <BuildSearch operators label={text('compare.baselineOperator')} placeholder={baseline ? text('compare.replace') : text('compare.find')}
          choices={choices} pick={selectBaseline} />
      </div>
      <div ref={peerPicker} className={css.picker}>
        <p className={css.pickerLabel}>{text('compare.peers')}</p>
        <BuildSearch operators label={text('compare.addPeer')} placeholder={text('compare.addPlaceholder')}
          choices={choices.filter(choice => !selected.has(choice.id))} pick={addPeer} />
      </div>
    </div>
    <section className={`panel ${css.panel}`} aria-labelledby="operator-comparison-stats">
      <div className={css.panelHeading}>
        <h2 className="section-title" id="operator-comparison-stats">{text('compare.title')}</h2>
        <span className="hint">{text('compare.level')}</span>
        <InfoPopover label={text('compare.info')}>
          <p>{text('compare.hint')}</p>
          <p>{text('compare.trait')}</p>
        </InfoPopover>
      </div>
      {columns.length > 1 && <button type="button" className={`ghost btn-sm ${css.reset}`} onClick={event => {
        update(defaultQuery);
        setShowDifferences(true);
        if (event.detail === 0) baselinePicker.current?.querySelector('input')?.focus();
      }}>{text('roster.reset')}</button>}
      {columns.length ? <>
        {baseline && peers.length > 0 && <label className={`check ${css.differences}`}>
          <input type="checkbox" checked={showDifferences} onChange={event => setShowDifferences(event.target.checked)} />
          {text('compare.showDifferences')}
        </label>}
        {!baseline && <p className={`hint ${css.differences}`}>{text('compare.chooseBaseline')}</p>}
        <ScrollRow label={text('statsPanel.title')} className={css.scroll} controls="before" persistentScrollbar>
          <table ref={table} className={css.table}
            style={{ '--columns': columns.length } as CSSProperties}>
            <caption className="visually-hidden">{text('compare.caption')}</caption>
            <colgroup><col className={css.statColumn} />{columns.map(operator => <col key={operator.name} />)}</colgroup>
            <thead>
              <tr>
                <th scope="col" className={css.statHeading}>{text('compare.stat')}</th>
                {columns.map(operator => <OperatorHeading key={operator.name} operator={operator} baseline={operator === baseline}
                  remove={event => removeOperator(operator.name, operator === baseline, event)} />)}
              </tr>
            </thead>
            <tbody>
              {stats.map(({ key, seconds, preference = 'higher' }) => {
                const unit = seconds ? ` ${text('stat.seconds')}` : '';
                const reference = baseline && rosterStatValue(baseline, key);
                return <tr key={key}>
                  <th scope="row"><span aria-hidden="true"><OperatorGameIcon src={`/stat-icons/${STAT_ICONS[key]}.webp`} label={text(`stat.${key}`)} size={16} /></span>{text(`stat.${key}`)}</th>
                  {columns.map(operator => <StatCell key={operator.name} value={rosterStatValue(operator, key)}
                    baseline={reference} isBaseline={operator === baseline} unit={unit}
                    preference={preference} showDifferences={showDifferences} interval={key === 'interval'} />)}
                </tr>;
              })}
            </tbody>
          </table>
        </ScrollRow>
      </> : <div className={css.empty}>
        <p className={css.emptyTitle}>{text('compare.empty')}</p>
        <OperatorShortcuts label={text('compare.baselineOperator')}
          choices={choices.filter(choice => !roster.get(choice.id)?.portraitPending)}
          pick={(id, keyboard) => {
            selectBaseline(id);
            // The pressed portrait goes with the empty state: a keyboard reader goes on to the peers.
            if (keyboard) peerPicker.current?.querySelector('input')?.focus();
          }} />
      </div>}
    </section>
  </main>;
}

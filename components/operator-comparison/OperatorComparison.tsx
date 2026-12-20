import CatalogueLink from '@/components/ui/CatalogueLink';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import BuildSearch from '@/components/dps/BuildSearch';
import OperatorShortcuts from '@/components/operators/OperatorShortcuts';
import OperatorGameIcon, { STAT_ICONS } from '@/components/operators/OperatorGameIcon';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import FilterSheet, { type ActiveFilter } from '@/components/ui/FilterSheet';
import InfoPopover from '@/components/ui/InfoPopover';
import ScrollRow from '@/components/ui/ScrollRow';
import SegmentedControl from '@/components/ui/SegmentedControl';
import StyledSelect from '@/components/ui/StyledSelect';
import XButton from '@/components/ui/XButton';
import { useClassWord } from '@/components/operators/classStrings';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { getBranchIconPath, getClassIconPath } from '@/lib/operators/classBranchIcons';
import { sortClasses } from '@/lib/operators/classOrder';
import { filterValues, toggleFilter } from '@/lib/operators/rosterFilters';
import { operatorHref } from '@/lib/operators/operatorHref';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import type { StatKey } from '@/lib/operators/operatorStats';
import { rosterStatValue, type RosterOperator, type RosterMetadata } from '@/lib/operators/rosterSort';
import { rankStat, type StatPreference, type StatRank } from '@/lib/operators/statRanks';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from '@/components/operators/strings';
import css from './OperatorComparison.module.css';

export type ComparisonOperator = Pick<RosterOperator, 'name' | 'class' | 'branch' | 'rarity' | 'portraitPending'>
  & Pick<RosterMetadata, 'stats'>;

/** Each other ranks every column; Baseline shows each column's difference from the first. */
type Mode = 'all' | 'baseline';

/** The rows, in order; the times are in seconds. */
const stats: { key: StatKey; seconds?: boolean; preference?: StatPreference }[] = [
  { key: 'hp' }, { key: 'atk' }, { key: 'def' }, { key: 'res' },
  { key: 'interval', seconds: true, preference: 'lower' }, { key: 'dp', preference: 'lower' },
  { key: 'block', preference: 'neutral' },
  { key: 'redeploy', seconds: true, preference: 'lower' },
];
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const signed = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const defaultQuery = { baseline: '', compare: '' };
const noFilters = { rarity: '', class: '', branch: '' };
/** The filters narrow the pickers' suggestions, never the page, so there is no height to hold. */
const noHold = { capture: () => {} };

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

function StatCell({ value, baseline, isBaseline, unit, preference, showDifferences, interval, rank }: {
  value?: number; baseline?: number; isBaseline: boolean; unit: string; preference: StatPreference; showDifferences: boolean; interval: boolean;
  /** Each other: this column's place among the compared values, if marked. null in Baseline. */
  rank: StatRank | undefined | null;
}) {
  const text = useSiteText(OPERATOR_TEXT);
  if (rank !== null) {
    const marked = showDifferences ? rank : undefined;
    return <td data-comparison={marked}>
      <div className={css.column}>
        <div className={css.reading}>
          {value === undefined ? <span className={css.unavailable}><span aria-hidden="true">—</span><span className="visually-hidden">{text('compare.unavailable')}</span></span>
            : <span className={css.readingValue}>{number.format(value)}{unit}</span>}
          {marked && <span className="visually-hidden">{text(marked === 'best' ? 'compare.best' : 'compare.worst')}</span>}
        </div>
      </div>
    </td>;
  }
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
  const classWord = useClassWord();
  const { branchName } = useOfficialRecordNames();
  const [showDifferences, setShowDifferences] = useState(true);
  const [filters, setFilters] = useState(noFilters);
  const baselinePicker = useRef<HTMLDivElement>(null);
  const peerPicker = useRef<HTMLDivElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const addedPeer = useRef(false);
  const roster = useMemo(() => new Map(operators.map(operator => [operator.name, operator])), [operators]);
  const choices = useMemo(() => operators.map(operator => ({
    id: operator.name, name: operator.name, rarity: operator.rarity ?? undefined,
    subclass: operator.branch ?? operator.class ?? undefined, icon: getOperatorIconPath(operator),
  })).sort((a, b) => a.name.localeCompare(b.name)), [operators]);
  const rarities = useMemo(() => [...new Set(operators.flatMap(operator => operator.rarity ? [operator.rarity] : []))].sort((a, b) => b - a), [operators]);
  const classes = useMemo(() => sortClasses(operators.flatMap(operator => operator.class ? [operator.class] : [])), [operators]);
  const rarityValues = filterValues(filters.rarity);
  const classValues = filterValues(filters.class);
  const branchValues = filterValues(filters.branch);
  const branchClasses = useMemo(() => new Map(operators.flatMap(operator => operator.branch ? [[operator.branch, operator.class ?? '']] : [])), [operators]);
  // As on the roster, the subclasses narrow to the classes picked.
  const branches = [...branchClasses]
    .filter(([branch, className]) => !classValues.length || classValues.includes(className) || branchValues.includes(branch))
    .sort(([a, aClass], [b, bClass]) => classes.indexOf(aClass) - classes.indexOf(bClass) || branchName(a).localeCompare(branchName(b)))
    .map(([branch, className]) => ({ value: branch, label: branchName(branch), group: classWord(className) }));
  const filtered = choices.filter(choice => {
    const operator = roster.get(choice.id)!;
    return (!rarityValues.length || rarityValues.includes(String(operator.rarity)))
      && (!classValues.length || classValues.includes(operator.class ?? ''))
      && (!branchValues.length || branchValues.includes(operator.branch ?? ''));
  });
  const activeFilters: ActiveFilter[] = [
    ...rarityValues.map(value => ({ key: `rarity:${value}`, label: `${value}★`, remove: () => setFilters(current => ({ ...current, rarity: toggleFilter(current.rarity, value) })) })),
    ...classValues.map(value => ({ key: `class:${value}`, label: classWord(value), remove: () => setFilters(current => ({ ...current, class: toggleFilter(current.class, value) })) })),
    ...branchValues.map(value => ({ key: `branch:${value}`, label: branchName(value), remove: () => setFilters(current => ({ ...current, branch: toggleFilter(current.branch, value) })) })),
  ];
  const baseline = roster.get(query.baseline);
  const peers = [...new Set(query.compare.split('|'))].flatMap(name => {
    const operator = roster.get(name);
    return operator && name !== baseline?.name ? [operator] : [];
  });
  const peerNames = peers.map(operator => operator.name);
  const selected = new Set([baseline?.name, ...peerNames]);
  const columns = baseline ? [baseline, ...peers] : peers;
  // No baseline means every column is ranked against the others.
  const mode: Mode = baseline ? 'baseline' : 'all';

  function selectBaseline(name: string) {
    if (roster.has(name)) update({ baseline: name, compare: peerNames.filter(peer => peer !== name).join('|') });
  }

  function addPeer(name: string) {
    if (!roster.has(name) || selected.has(name)) return;
    addedPeer.current = true;
    update({ compare: [...peerNames, name].join('|') });
  }

  /** Switching keeps every column: the baseline becomes the first of the others, and back. */
  function switchMode(next: Mode) {
    if (next === 'all' && baseline) update({ baseline: '', compare: [baseline.name, ...peerNames].join('|') });
    if (next === 'baseline' && !baseline && peers.length) update({ baseline: peerNames[0], compare: peerNames.slice(1).join('|') });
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

  const filterControls = <>
    <div className={css.chipGroup} role="group" aria-label={text('roster.rarity')}>
      {rarities.map(rarity => <button type="button" key={rarity} className="filter-chip" aria-label={text('roster.stars', { count: rarity })}
        aria-pressed={rarityValues.includes(String(rarity))}
        onClick={() => setFilters(current => ({ ...current, rarity: toggleFilter(current.rarity, String(rarity)) }))}>{rarity}★</button>)}
    </div>
    <div className={css.chipGroup} role="group" aria-label={text('roster.class')}>
      {classes.map(name => {
        const icon = getClassIconPath(name);
        return <button type="button" key={name} className={`filter-chip ${css.iconChip}`} aria-label={classWord(name)} title={classWord(name)}
          aria-pressed={classValues.includes(name)}
          onClick={() => setFilters(current => ({ ...current, class: toggleFilter(current.class, name) }))}>
          {icon ? <OperatorGameIcon src={icon} label={classWord(name)} size={24} /> : classWord(name)}
        </button>;
      })}
    </div>
    <StyledSelect multiple className={css.branch} label={text('roster.subclass')} value={branchValues} placeholder={text('roster.allSubclasses')}
      onChange={values => setFilters(current => ({ ...current, branch: values.join(',') }))} options={branches}
      renderOption={option => <>{getBranchIconPath(option.value) && <span aria-hidden="true"><OperatorGameIcon src={getBranchIconPath(option.value)!} label={option.label} size={20} /></span>}<span>{option.label}</span></>} />
  </>;

  return <main>
    <div className={css.pickers}>
      <div ref={peerPicker} className={css.picker}>
        <p className={css.pickerLabel}>{text('compare.peers')}</p>
        <BuildSearch operators label={text('compare.addPeer')} placeholder={text('compare.addPlaceholder')}
          choices={filtered.filter(choice => !selected.has(choice.id))} pick={addPeer} />
      </div>
      <div ref={baselinePicker} className={css.picker}>
        <p className={css.pickerLabel}>{text('compare.baselineOperator')} <span className={css.optional}>{text('compare.optional')}</span></p>
        <BuildSearch operators label={text('compare.baselineOperator')} placeholder={baseline ? text('compare.replace') : text('compare.find')}
          choices={filtered} pick={selectBaseline} />
      </div>
    </div>
    <div className={css.filters}>
      <FilterSheet controlsClassName={css.filters} active={activeFilters} onReset={() => setFilters(noFilters)} hold={noHold} controls={filterControls} />
    </div>
    <section className={`panel ${css.panel}`} aria-labelledby="operator-comparison-stats">
      <div className={css.panelHeading}>
        <h2 className="section-title" id="operator-comparison-stats">{text('compare.title')}</h2>
        <span className="hint">{text('compare.level')}</span>
        <InfoPopover label={text('compare.info')}>
          <p>{text('compare.hint')}</p>
          <p>{text('compare.rankHint')}</p>
          <p>{text('compare.trait')}</p>
        </InfoPopover>
      </div>
      {columns.length > 1 && <button type="button" className={`ghost btn-sm ${css.reset}`} onClick={event => {
        update(defaultQuery);
        setShowDifferences(true);
        if (event.detail === 0) peerPicker.current?.querySelector('input')?.focus();
      }}>{text('roster.reset')}</button>}
      {columns.length ? <>
        {columns.length > 1 && <div className={css.view}>
          <SegmentedControl label={text('compare.mode')} value={mode} onChange={switchMode} options={[
            { value: 'all', label: text('compare.mode.all') },
            { value: 'baseline', label: text('compare.mode.baseline') },
          ]} />
          <label className={`check ${css.differences}`}>
            <input type="checkbox" checked={showDifferences} onChange={event => setShowDifferences(event.target.checked)} />
            {text(mode === 'all' ? 'compare.showRanks' : 'compare.showDifferences')}
          </label>
        </div>}
        <ScrollRow label={text('statsPanel.title')} className={css.scroll} controls="before" persistentScrollbar>
          <table ref={table} className={css.table}
            style={{ '--columns': columns.length } as CSSProperties}>
            <caption className="visually-hidden">{text(mode === 'all' ? 'compare.captionAll' : 'compare.caption')}</caption>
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
                const values = columns.map(operator => rosterStatValue(operator, key));
                const ranks = mode === 'all' ? rankStat(values, preference) : undefined;
                return <tr key={key}>
                  <th scope="row"><span aria-hidden="true"><OperatorGameIcon src={`/stat-icons/${STAT_ICONS[key]}.webp`} label={text(`stat.${key}`)} size={16} /></span>{text(`stat.${key}`)}</th>
                  {columns.map((operator, index) => <StatCell key={operator.name} value={values[index]}
                    baseline={reference} isBaseline={operator === baseline} unit={unit}
                    preference={preference} showDifferences={showDifferences} interval={key === 'interval'}
                    rank={ranks ? ranks[index] : null} />)}
                </tr>;
              })}
            </tbody>
          </table>
        </ScrollRow>
      </> : <div className={css.empty}>
        <p className={css.emptyTitle}>{text('compare.start')}</p>
        <OperatorShortcuts label={text('compare.peers')}
          choices={choices.filter(choice => !roster.get(choice.id)?.portraitPending)}
          pick={(id, keyboard) => {
            addPeer(id);
            // The pressed portrait goes with the empty state: a keyboard reader goes on to the picker.
            if (keyboard) peerPicker.current?.querySelector('input')?.focus();
          }} />
      </div>}
    </section>
  </main>;
}

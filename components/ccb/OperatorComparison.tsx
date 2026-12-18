import Link from 'next/link';
import { useEffect, useId, useRef, useState, type MouseEvent } from 'react';
import { ContentArt, ContentImg } from '@/components/content/ContentImage';
import InfoPopover from '@/components/ui/InfoPopover';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import StyledSelect from '@/components/ui/StyledSelect';
import XButton from '@/components/ui/XButton';
import { useAccount, type AccountRecord } from '@/lib/account/accountStore';
import { accountBuild, calculateOperatorBuild } from '@/lib/ccb/operatorBuild';
import type { TeamBuild, TeamPresetMember } from '@/lib/ccb/teamPreset';
import type { Contract, OperatorBuildData } from '@/lib/ccb/types';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { getClassIconPath } from '@/lib/operators/classBranchIcons';
import { getOperatorSearchResults } from '@/lib/operators/operatorSearch';
import { clampInteger } from '@/lib/operators/operatorStats';
import BattleplanDialog from './BattleplanDialog';
import PresetsDialog, { type PresetBoard } from './PresetsDialog';
import StatComparison, { StatGlyph, formatStatValue, statChange } from './StatComparison';
import { CCB_TEXT } from './strings';
import type { TeamDeployOverride } from '@/components/stages/StageDeployBar';
import shared from './Battleplan.module.css';
import styles from './OperatorComparison.module.css';

interface Member {
  name: string;
  custom?: { build: TeamBuild; accountKey?: string; moduleId?: string };
}

// A name without an explicit build uses the current account or the base build.
type SquadMember = { name: string } & Partial<TeamPresetMember>;

type OperatorRecord = OperatorBuildData | 'loading' | 'error';

const TEAM_COLUMNS = [
  { key: 'hp', labelKey: 'stats.hp' },
  { key: 'atk', labelKey: 'stats.atk' },
  { key: 'def', labelKey: 'stats.def' },
  { key: 'res', labelKey: 'stats.res' },
  { key: 'dp', labelKey: 'stats.dp' },
  { key: 'block', labelKey: 'stats.block' },
  { key: 'redeploy', labelKey: 'stats.redeploy' },
  { key: 'interval', labelKey: 'stats.interval' },
] as const;

export default function OperatorComparison({ operators, icons, contracts, presetBoard, about, emptyText, format = formatStatValue, initialTeam, onTeamChange, onTeamDeployChange }: {
  operators: string[];
  icons: Record<string, string>;
  contracts: Contract[];
  presetBoard: PresetBoard | null;
  about?: string;
  emptyText?: string;
  format?: typeof formatStatValue;
  initialTeam?: SquadMember[];
  onTeamChange?: (members: SquadMember[]) => void;
  onTeamDeployChange?: (team: ReadonlyMap<string, TeamDeployOverride>) => void;
}) {
  const t = useSiteText(CCB_TEXT);
  const official = useOfficialRecordNames();
  const displayOperator = (name: string) => official.operator(name) ?? name;
  const account = useAccount();
  const [query, setQuery] = useState('');
  const [suggestUp, setSuggestUp] = useState(false);
  const initial = useRef(initialTeam);
  const [team, setTeam] = useState<Member[]>(() => (initialTeam ?? []).map(({ name, build, moduleId }) => ({
    name, custom: build ? { build, moduleId } : undefined,
  })));
  const [active, setActive] = useState('');
  const [editing, setEditing] = useState(false);
  const [records, setRecords] = useState(new Map<string, OperatorRecord>());
  const requests = useRef(new Map<string, AbortController>());
  const search = useRef<HTMLInputElement>(null);
  const editButtons = useRef(new Map<string, HTMLButtonElement>());
  const titleId = useId();

  useEffect(() => {
    const pending = requests.current;
    for (const { name } of initial.current ?? []) void fetchOperator(name);
    return () => {
      for (const request of pending.values()) request.abort();
      pending.clear();
    };
  }, []);

  useEffect(() => {
    // Explicit edits only. Never send account keys or default account builds.
    onTeamChange?.(team.map(({ name, custom }) => ({
      name, build: custom?.build, moduleId: custom?.moduleId,
    })));
  }, [team, onTeamChange]);

  async function fetchOperator(name: string) {
    if (requests.current.has(name)) return;
    const controller = new AbortController();
    requests.current.set(name, controller);
    setRecords(current => new Map(current).set(name, 'loading'));
    try {
      const response = await fetch(`/api/ccb/operator/${encodeURIComponent(name)}`, { signal: controller.signal });
      if (!response.ok) throw new Error('Operator stats are unavailable');
      const record = await response.json() as OperatorBuildData;
      if (!controller.signal.aborted) setRecords(current => new Map(current).set(name, record));
    } catch {
      if (!controller.signal.aborted) setRecords(current => new Map(current).set(name, 'error'));
    } finally {
      if (requests.current.get(name) === controller) requests.current.delete(name);
    }
  }

  function dropOperator(name: string) {
    requests.current.get(name)?.abort();
    requests.current.delete(name);
    setRecords(current => {
      const next = new Map(current);
      next.delete(name);
      return next;
    });
  }

  function addOperator(name: string) {
    if (team.some(row => row.name === name)) return;
    setTeam(current => [...current, { name }]);
    setActive(name);
    setQuery('');
    void fetchOperator(name);
  }

  function removeOperator(name: string, event: MouseEvent<HTMLButtonElement>) {
    const index = team.findIndex(row => row.name === name);
    const next = team[index + 1] ?? team[index - 1];
    if (event.detail === 0) {
      (next ? editButtons.current.get(next.name) : search.current)?.focus({ preventScroll: true });
    }
    if (name === active) setActive(next?.name ?? '');
    setTeam(current => current.filter(row => row.name !== name));
    dropOperator(name);
  }

  function editOperator(name: string) {
    setActive(name);
    setEditing(true);
  }

  function changeBuild(build: TeamBuild | null) {
    const record = records.get(active);
    const moduleId = onTeamChange && build && typeof record === 'object' ? record.modules[build.moduleIndex]?.moduleId : undefined;
    setTeam(current => current.map(row => row.name === active ? {
      name: row.name,
      custom: build ? { build, moduleId, accountKey: row.custom && row.custom.accountKey === undefined ? undefined : accountKey } : undefined,
    } : row));
  }

  const accountKey = `${account?.server ?? ''}/${account?.importedAt ?? ''}`;
  const members = team.map(row => {
    const record = records.get(row.name);
    const operator = typeof record === 'object' ? record : undefined;
    const owned = account?.operatorBuilds?.[row.name];
    const custom = row.custom && (row.custom.accountKey === undefined || row.custom.accountKey === accountKey) ? row.custom : null;
    let build = operator ? custom?.build ?? accountBuild(operator, owned) : undefined;
    if (operator && build && custom?.moduleId) {
      build = { ...build, moduleIndex: operator.modules.findIndex(module => module.moduleId === custom.moduleId) };
    }
    return { ...row, record, operator, build, stats: operator && build ? calculateOperatorBuild(operator, build, contracts) : null };
  });
  const deploySummary = members.map(row => [
    row.name,
    row.stats?.modified.dp ?? null,
    row.stats?.phase.elite ?? row.build?.elite ?? 2,
  ] as const);
  const deploySummaryKey = JSON.stringify(deploySummary);
  useEffect(() => {
    if (!onTeamDeployChange) return;
    const next = new Map<string, TeamDeployOverride>();
    for (const [name, dpCost, elite] of JSON.parse(deploySummaryKey) as [string, number | null, number][]) {
      next.set(name, { dpCost, elite });
    }
    onTeamDeployChange(next);
  }, [deploySummaryKey, onTeamDeployChange]);
  const selected = members.find(row => row.name === active);
  const teamNames = new Set(team.map(row => row.name));
  const matches = !query.trim() ? [] : getOperatorSearchResults(
    operators.filter(name => !teamNames.has(name)).map(name => {
      const local = official.operator(name);
      return local ? { name, otherLanguages: { [official.lang]: local } } : { name };
    }), query,
  ).map(row => row.name);
  const currentTeam = presetBoard && members.length && members.every(row => row.build !== undefined)
    ? members.flatMap(row => row.build ? [{
      name: row.name,
      build: row.build,
      moduleId: row.operator?.modules[row.build.moduleIndex]?.moduleId,
    }] : [])
    : null;

  function loadTeam(preset: TeamPresetMember[]) {
    const next = new Set(preset.map(row => row.name));
    for (const member of team) if (!next.has(member.name)) dropOperator(member.name);
    setTeam(preset.map(({ name, build, moduleId }) => ({ name, custom: { build, moduleId } })));
    setActive(preset[0]?.name ?? '');
    setQuery('');
    for (const { name } of preset) {
      const record = records.get(name);
      if (!record || record === 'error') void fetchOperator(name);
    }
  }

  function searchOperators(value: string) {
    setQuery(value);
    const field = search.current?.getBoundingClientRect();
    if (!field) return;
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const below = top + (viewport?.height ?? window.innerHeight) - field.bottom;
    // Leave enough room for a few result rows when the keyboard or viewport crowds the field.
    setSuggestUp(below < 160 && field.top - top > below);
  }

  return <section className={`panel op-section ${styles.team}`} aria-labelledby={titleId}>
    <div className={styles.title}>
      <h2 id={titleId}>{t('team.title')}</h2>
      <span className={styles.count} role="status">{team.length}<span className="visually-hidden">{t('team.countSuffix')}</span></span>
      <InfoPopover label={t('team.aboutLabel')}>
        <p>{about ?? t('team.aboutBody')}</p>
      </InfoPopover>
    </div>
    <SearchInput
      inputRef={search}
      label={t('team.searchLabel')}
      placeholder={t('team.searchPlaceholder')}
      value={query}
      onChange={searchOperators}
      upward={suggestUp}
      suggestions={matches}
      getKey={name => name}
      renderSuggestion={name => <span className={shared.suggestion}>
        {icons[name] && <ContentImg src={icons[name]} alt="" width={28} height={28} />}
        {displayOperator(name)}
      </span>}
      onPick={addOperator}
      suggestLabel={t('team.matching')}
      emptyText={t('team.noMatch')}
    />
    {members.length ? <>
      <table className={styles.teamTable} aria-label={t('team.tableLabel')} role="table">
        <thead className={styles.teamHeading} role="rowgroup"><tr role="row">
          <th scope="col" role="columnheader">{t('team.operatorColumn')}</th>
          {TEAM_COLUMNS.map(({ key, labelKey }) => <th key={key} scope="col" role="columnheader">
            <span className={styles.columnLabel}><StatGlyph stat={key} />{t(labelKey)}</span>
          </th>)}
        </tr></thead>
        <tbody className={styles.teamBody} role="rowgroup">{members.map(({ name, operator, record, stats }) => {
          const classIcon = getClassIconPath(operator?.className);
          const displayName = displayOperator(name);
          return <tr key={name} className={styles.teamRow} data-active={name === active || undefined} role="row">
            <th scope="row" role="rowheader">
              <div className={styles.member}>
                <button
                  type="button"
                  className={`btn-bare ${styles.memberButton}`}
                  aria-label={t('team.editBuild', { operator: displayName })}
                  aria-haspopup="dialog"
                  ref={button => { if (button) editButtons.current.set(name, button); else editButtons.current.delete(name); }}
                  onClick={() => editOperator(name)}
                >
                  {icons[name] && <ContentImg className={styles.portrait} src={icons[name]} alt="" width={32} height={32} />}
                  <span className={styles.memberIdentity}>
                    <span className={styles.memberName}>{displayName}</span>
                    {operator?.className && <span className={styles.memberMeta}>
                      {classIcon && <ContentArt src={classIcon} className={`mode-mark ${styles.classIcon}`} aria-hidden="true" />}
                      <span>{operator.className}{stats && t('team.eliteLevel', { elite: stats.phase.elite, level: stats.level })}</span>
                    </span>}
                  </span>
                </button>
                <XButton label={t('team.removeOperator', { operator: displayName })} onClick={event => removeOperator(name, event)} />
              </div>
            </th>
            {stats ? TEAM_COLUMNS.map(({ key, labelKey }) => {
              const change = statChange(stats.original[key], stats.modified[key], format);
              return <td role="cell" className={styles.metric} key={key}>
                <span className={styles.mobileLabel} aria-hidden="true">{t(labelKey)}</span>
                <span>{format(stats.modified[key])}</span>
                <small className={change?.direction} aria-hidden={!change}>{change?.text}</small>
              </td>;
            }) : <td role="cell" className={styles.rowStatus} colSpan={TEAM_COLUMNS.length}>
              {record === 'error' ? <button className="ghost btn-sm" type="button" aria-label={t('team.retryOperator', { operator: displayName })} onClick={() => void fetchOperator(name)}>{t('team.retryStats')}</button>
                : record === 'loading' || !record ? <span role="status">{t('team.loadingStats')}</span> : t('team.statsUnavailable')}
            </td>}
          </tr>;
        })}</tbody>
      </table>
      {editing && selected && <BattleplanDialog wide label={t('team.buildTitle', { operator: displayOperator(selected.name) })} onClose={() => setEditing(false)}>
        {selected.operator && selected.build && selected.stats ? <BuildEditor
          operator={selected.operator}
          displayName={displayOperator(selected.name)}
          icon={icons[selected.name]}
          account={account}
          build={selected.build}
          stats={selected.stats}
          format={format}
          onChange={changeBuild}
        /> : <p className={shared.note}>{selected.record === 'error' ? t('team.statsUnavailable') : t('team.loadingStats')}</p>}
      </BattleplanDialog>}
    </> : <p className={shared.empty}>{emptyText ?? t('team.empty')}</p>}
    {presetBoard && <PresetsDialog {...presetBoard} operators={operators} currentTeam={currentTeam} onLoadTeam={loadTeam} />}
  </section>;
}

function BuildEditor({ operator, displayName, icon, account, build, stats, format, onChange }: {
  format: typeof formatStatValue;
  operator: OperatorBuildData;
  displayName: string;
  icon?: string;
  account: AccountRecord | null;
  build: TeamBuild;
  stats: NonNullable<ReturnType<typeof calculateOperatorBuild>>;
  onChange: (value: TeamBuild | null) => void;
}) {
  const t = useSiteText(CCB_TEXT);
  const owned = account?.operatorBuilds?.[operator.name];
  const { phase, level, moduleMinLevel, moduleAvailable, activeModule, moduleStage, tile, original, modified } = stats;
  function update(patch: Partial<TeamBuild>) { onChange({ ...build, ...patch }); }
  return <>
    <div className={shared.row}>
      {icon && <ContentImg src={icon} alt="" width={40} height={40} />}
      <button className="ghost btn-sm" type="button" onClick={() => onChange(null)}>{owned ? t('team.resetAccount') : t('team.resetDefault')}</button>
    </div>
    <div className={styles.editorGrid}>
      <div className={styles.editorFields}>
        <p className={`hint ${shared.note}`}>{owned ? t('team.defaultImported', { server: account?.server ?? '' }) : <>{t('team.defaultBase')} <Link href="/account">{t('team.importAccount')}</Link></>} {owned && (owned.trust === undefined || owned.equippedModule === undefined) && t('team.olderImportNote')}</p>
        <div className={shared.fields}>
          <div className={shared.field}><span>{t('team.promotion')}</span><StyledSelect label={t('team.promotionLabel')} value={String(phase.elite)} options={(operator.stats?.phases ?? []).map(row => ({ value: String(row.elite), label: t('team.eliteOption', { elite: row.elite }) }))} onChange={value => update({ elite: Number(value), level: 1, moduleIndex: -1 })} /></div>
          <label>{t('team.level')}<input aria-label={t('team.levelLabel')} type="number" min={phase.minLevel} max={phase.maxLevel} value={level} onChange={event => update({ level: clampInteger(event.target.valueAsNumber, phase.minLevel, phase.maxLevel) })} /></label>
          <div className={shared.field}><span>{t('team.potential')}</span><StyledSelect label={t('team.potentialLabel')} value={String(build.potential)} options={Array.from({ length: operator.potential.levels.length ? 6 : 1 }, (_, index) => ({ value: String(index + 1), label: `P${index + 1}` }))} onChange={value => update({ potential: Number(value) })} /></div>
          <label>{t('team.trust')}<input aria-label={t('team.trustLabel')} type="number" min={0} max={200} value={build.trust} onChange={event => update({ trust: clampInteger(event.target.valueAsNumber, 0, 200) })} /></label>
          <div className={`${shared.field} ${shared.wide}`}><span>{t('team.module')}{!moduleAvailable && operator.modules.some(row => row.type === 'Upgrade') && t('team.moduleUnlock', { level: moduleMinLevel })}</span><StyledSelect label={t('team.moduleLabel')} value={String(activeModule ? build.moduleIndex : -1)} disabled={!moduleAvailable} options={[{ value: '-1', label: t('team.moduleNone') }, ...operator.modules.flatMap((row, index) => row.type === 'Upgrade' ? [{ value: String(index), label: row.name ?? t('team.moduleOption', { index }) }] : [])]} onChange={value => update({ moduleIndex: Number(value), moduleStage: 0 })} /></div>
          {activeModule && <div className={shared.field}><span>{t('team.moduleLevel')}</span><StyledSelect label={t('team.moduleLevel')} value={String(moduleStage)} options={activeModule.stages.map((_, index) => ({ value: String(index), label: String(index + 1) }))} onChange={value => update({ moduleStage: Number(value) })} /></div>}
        </div>
        <div className={shared.row}>
          {operator.bothTiles && <SegmentedControl label={t('team.deployTile')} value={tile} onChange={value => update({ tile: value })} options={[{ value: 'ground', label: t('team.groundTile') }, { value: 'high', label: t('team.highTile') }]} />}
          <label className={shared.inlineField}>{t('team.elapsed')}<input aria-label={t('team.elapsed')} type="number" min={0} max={9999} value={build.elapsed} onChange={event => update({ elapsed: clampInteger(event.target.valueAsNumber, 0, 9999) })} /></label>
        </div>
      </div>
      <div className={styles.editorStats}><StatComparison format={format} label={t('stats.comparisonLabel', { name: displayName })} original={original} modified={modified} /></div>
    </div>
  </>;
}

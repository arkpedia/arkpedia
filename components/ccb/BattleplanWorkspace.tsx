import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { ContentImg } from '@/components/content/ContentImage';
import EnemyRecord from '@/components/enemies/EnemyRecord';
import BattleplanDialog, { jumpToDialogSection } from './BattleplanDialog';
import BattleplanStage, { BattleplanStageDetails } from './BattleplanStage';
import type { TeamDeployOverride } from '@/components/stages/StageDeployBar';
import { CcbGlyph } from './art';
import SeasonHub from './SeasonHub';
import { CCB_TEXT } from './strings';
import OperatorComparison from './OperatorComparison';
import EnemyComparison from './EnemyComparison';
import ContractBoard, { ContractTree } from './ContractBoard';
import RiskCanvas from './RiskCanvas';
import BattleplanGuides from './BattleplanGuides';
import StatComparison from './StatComparison';
import {
  ccbActiveModifierSummaries, ccbAreaName, ccbEnemyName, ccbGroupName, ccbMapName,
} from '@/lib/ccb/localization';
import {
  board, groupComplete, maximumRisk, modifiedStats,
  replacementId, stageModifiers, resolvedDescription, toggleContract, toggleContractGroup, totalRisk,
} from '@/lib/ccb/modifiers';
import type { BattleplanData, BattleplanEnemy } from '@/lib/ccb/types';
import type { PresetRisks } from '@/lib/ccb/presets';
import { baseSelection, matrixScore, matrixSeasons, maximumMatrixScore, toggleIndicator } from '@/lib/ccb/matrix';
import { buildBattleplanSearch, defaultBattleplanTarget, defaultSeasonMap, parseBattleplanUrl } from '@/lib/ccb/urlState';
import { SiteTextContext, useSiteText } from '@/lib/i18n/useSiteText';
import { MatrixBoard, MatrixHub } from '@/components/matrix/MatrixWorkspace';
import { MATRIX_TEXT } from '@/components/matrix/strings';
import styles from './Battleplan.module.css';
import { holdInView } from '@/lib/nav/holdInView';

const RISK_CATEGORIES = 'ccb-risk-categories';
const riskSection = (id: string) => `ccb-risk-${id}`;

/** `mode` 'matrix' shows the Holographic Combat Matrix: its own batch picker and indicator board over the same stage,
 *  enemy and operator panels. */
export default function BattleplanWorkspace({ seasons: battleplanSeasons, operators, operatorIcons, source, stageTileLegend, hiddenSpawnsPlaced, matrix, mode = 'ccb' }: BattleplanData & { mode?: 'ccb' | 'matrix' }) {
  const t = useSiteText(CCB_TEXT);
  const m = useSiteText(MATRIX_TEXT);
  const { lang } = useContext(SiteTextContext);
  const matrixMode = mode === 'matrix';
  const seasons = useMemo(() => matrixMode ? matrixSeasons(matrix) : battleplanSeasons, [matrixMode, matrix, battleplanSeasons]);
  const { season: firstSeason } = defaultBattleplanTarget(seasons);
  const [initialUrl] = useState(() =>
    parseBattleplanUrl(typeof window === 'undefined' ? '' : window.location.search, seasons, matrixMode, matrix),
  );
  const [seasonId, setSeason] = useState(initialUrl.seasonId);
  const season = seasons.find(row => row.id === seasonId) ?? firstSeason;
  const [mapId, setMap] = useState(initialUrl.mapId);
  const [selections, setSelections] = useState<Record<string, string[]>>(initialUrl.selections);
  const [enemyId, setEnemy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'map' | 'risks' | 'modifiers' | 'enemy' | 'presets' | null>(null);
  const [riskCanvasOpen, setRiskCanvasOpen] = useState(false);
  const [activeRiskGroup, setActiveRiskGroup] = useState<string | null>(null);
  const [handbook, setHandbook] = useState<BattleplanEnemy | null>(null);
  const [teamOperators, setTeamOperators] = useState<ReadonlyMap<string, TeamDeployOverride>>(() => new Map());
  const [activeSection, setActiveSection] = useState<string>('ccb-stage');
  const { asPath } = useRouter();
  const stage = useRef<HTMLDivElement>(null);
  const squad = useRef<HTMLDivElement>(null);
  const handleTeamDeployChange = useCallback((next: ReadonlyMap<string, TeamDeployOverride>) => {
    setTeamOperators(next);
  }, []);
  useEffect(() => {
    const hash = window.location.hash;
    const target = hash === '#ccb-stage' ? stage.current : hash === '#ccb-squad' ? squad.current : null;
    // A second search on this page reuses the workspace. Keep the squad and each
    // map's risks while selecting the destination, just as the season picker does.
    if (!matrixMode) {
      const next = parseBattleplanUrl(window.location.search, seasons, false, []);
      setSeason(next.seasonId);
      setMap(next.mapId);
      setEnemy(null);
      setRiskCanvasOpen(false);
    }
    if (!target) return;
    target.scrollIntoView();
    target.focus({ preventScroll: true });
    // The stage's map player and the enemies' art arrive above the squad after this jump.
    return holdInView(target);
  }, [asPath, seasons, matrixMode]);
  useEffect(() => {
    const ids = matrixMode
      ? ['ccb-battlefields', 'ccb-indicators', 'ccb-stage', 'ccb-enemies', 'ccb-squad', 'ccb-guides']
      : ['ccb-battlefields', 'ccb-stage', 'ccb-enemies', 'ccb-squad', 'ccb-guides'];
    function syncActive() {
      // The jump bar wraps on small screens. Follow the anchor's responsive
      // scroll margin, with one pixel of tolerance for fractional scroll positions.
      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
      let current = ids[0];
      for (const id of ids) {
        const el = document.getElementById(id);
        if (!el) continue;
        const offset = parseFloat(getComputedStyle(el).scrollMarginTop) + 1;
        const top = el.getBoundingClientRect().top;
        if (top <= offset) current = id;
        // Short sections can share the final scroll position. Honour the link
        // when the page ends before its visible target reaches the jump bar.
        if (atEnd && top > offset && top < window.innerHeight && window.location.hash === `#${id}`) {
          current = id;
          break;
        }
      }
      setActiveSection(current);
    }
    syncActive();
    window.addEventListener('scroll', syncActive, { passive: true });
    window.addEventListener('resize', syncActive);
    window.addEventListener('hashchange', syncActive);
    return () => {
      window.removeEventListener('scroll', syncActive);
      window.removeEventListener('resize', syncActive);
      window.removeEventListener('hashchange', syncActive);
    };
  }, [matrixMode]);

  const map = season?.maps.find(row => row.id === mapId) ?? defaultSeasonMap(season);
  const identity = season && map ? `${season.id}/${map.id}` : '';
  const details = map?.details;
  const enemies = useMemo(() => details?.enemies ?? [], [details?.enemies]);
  const all = useMemo(() => map?.groups.flatMap(group => group.contracts) ?? [], [map?.groups]);
  // The Matrix stage behind this map: it starts with its base indicators on.
  const matrixStage = useMemo(
    () => matrixMode && season && map ? matrix.find(row => row.id === season.id)?.stages.find(row => row.id === map.id) : undefined,
    [matrixMode, matrix, season, map],
  );
  const initial = useMemo(() => matrixStage ? baseSelection(matrixStage) : [], [matrixStage]);
  const selected = useMemo(() => selections[identity] ?? initial, [selections, identity, initial]);
  const seasonDefaultMapId = defaultSeasonMap(season)?.id ?? '';
  useEffect(() => {
    if (!season || !map) return;
    const nextSearch = buildBattleplanSearch({
      currentSearch: window.location.search,
      seasonId: season.id,
      mapId: map.id,
      defaultSeasonId: firstSeason?.id ?? '',
      seasonDefaultMapId,
      matrixMode,
      dropSelection: season.id !== initialUrl.seasonId || map.id !== initialUrl.mapId,
    });
    if (nextSearch !== window.location.search) {
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${nextSearch}${window.location.hash}`);
    }
  }, [season, map, firstSeason?.id, seasonDefaultMapId, matrixMode, initialUrl.seasonId, initialUrl.mapId]);
  const active = useMemo(() => all.filter(contract => selected.includes(contract.id)), [all, selected]);
  const names = useMemo(
    () => Object.fromEntries([...enemies, ...(details?.variants ?? [])].map(item => [item.id, ccbEnemyName(item, lang)])),
    [enemies, details?.variants, lang],
  );
  const hiddenGroups = useMemo(() => new Set(active.flatMap(contract => contract.effects
    .filter(effect => effect.key === 'level_hidden_group_enable').map(effect => String(board(effect).key)))), [active]);
  const fielded = (row: BattleplanEnemy) => !row.conditional || !row.hiddenGroups.length || row.hiddenGroups.some(id => hiddenGroups.has(id));
  const enemy = enemies.find(row => row.id === enemyId) ?? enemies.find(row => !row.conditional) ?? enemies[0];
  const replacedId = enemy ? replacementId(enemy.id, active) : null;
  const replacement = replacedId !== enemy?.id ? details?.variants.find(row => row.id === replacedId) : undefined;
  const combatEnemy = replacement ?? enemy;
  const enemyStats = useMemo(
    () => combatEnemy ? modifiedStats(combatEnemy.stats, active, { side: 'enemy', id: combatEnemy.id }) : null,
    [combatEnemy, active],
  );
  const score = useMemo(
    () => matrixStage ? matrixScore(matrixStage, selected) : totalRisk(map?.groups ?? [], selected),
    [matrixStage, map?.groups, selected],
  );
  const max = useMemo(
    () => matrixStage ? maximumMatrixScore(matrixStage) : maximumRisk(map?.groups ?? []),
    [matrixStage, map?.groups],
  );
  // What the ticked contracts change in the stage view: banned tiles, the conditional enemies they field, and swaps.
  const stageRules = useMemo(() => {
    const keys = (key: string) => active.flatMap(contract => contract.effects.filter(effect => effect.key === key).map(effect => String(board(effect).key)));
    // A group one contract switches on, another can switch off again.
    const off = new Set(keys('level_hidden_group_disable'));
    const groups = new Set(keys('level_hidden_group_enable').filter(id => !off.has(id)));
    // How many of each enemy's conditional spawns these groups put on the field.
    const spawns = (details?.hiddenSpawns ?? []).filter(row => groups.has(row.group));
    const fieldedMap = new Map<string, number>();
    for (const row of spawns) {
      const slug = enemies.find(item => item.id === row.enemy_id)?.slug;
      if (slug) fieldedMap.set(slug, (fieldedMap.get(slug) ?? 0) + row.count);
    }
    const replaced = Object.fromEntries(enemies.flatMap(row => {
      const id = replacementId(row.id, active);
      const next = id === row.id ? undefined : details?.variants.find(other => other.id === id) ?? enemies.find(other => other.id === id);
      return next ? [[row.slug, { slug: next.slug, name: ccbEnemyName(next, lang), icon: next.icon }]] : [];
    }));
    const { battle, blocked } = stageModifiers(details?.battle, active);
    return {
      blockedTiles: blocked,
      fieldedEnemies: fieldedMap,
      replacedEnemies: replaced,
      // Placed only when their route numbers are the map's own (BattleplanData.hiddenSpawnsPlaced).
      extraSpawns: hiddenSpawnsPlaced ? spawns : [],
      extraPaths: details?.hiddenPaths,
      battleOverrides: {
        initialDp: battle.initialDp ?? null,
        dpRecovery: battle.dpRecovery ?? null,
        deployment: battle.deployment ?? null,
        life: battle.life ?? null,
      },
      teamOperators,
    };
  }, [active, details?.battle, details?.hiddenSpawns, details?.hiddenPaths, details?.variants, enemies, hiddenSpawnsPlaced, lang, teamOperators]);

  if (!season || !map) {
    return <main className={styles.workspace} data-mode={mode}><p className={styles.empty}>{t('stage.noStage')}</p></main>;
  }
  const mapDisplayName = ccbMapName(map, lang);
  const areaDisplayName = ccbAreaName(map, lang);
  const rotationLabel = t('testCriteria');
  const enemyDisplayName = enemy ? ccbEnemyName(enemy, lang) : '';
  const replacementDisplayName = replacement ? ccbEnemyName(replacement, lang) : '';
  const close = () => setDialog(null);
  const openRisks = (groupId: string | null) => {
    if (dialog === 'risks' && groupId !== null && groupId === activeRiskGroup) {
      jumpToDialogSection(riskSection(groupId));
      return;
    }
    setActiveRiskGroup(groupId);
    setDialog('risks');
  };
  const updateSelection = (update: (current: string[]) => string[]) => {
    setSelections(current => ({ ...current, [identity]: update(current[identity] ?? initial) }));
  };
  const loadRisks = (risks: PresetRisks) => {
    setSeason(risks.seasonId);
    setMap(risks.mapId);
    setEnemy(null);
    setSelections(current => ({ ...current, [`${risks.seasonId}/${risks.mapId}`]: risks.contracts }));
  };

  const renderRiskBoard = (inline: boolean) => <section id={inline ? undefined : RISK_CATEGORIES}
    tabIndex={inline ? undefined : -1} aria-label={t('risks.board')} className={styles.riskBoard}>
    <div className={styles.row}>
      {inline && <h2 className="section-title">{t('risks.title')}</h2>}
      <button className="ghost btn-sm" type="button" disabled={!selected.length} onClick={() => updateSelection(() => [])}>{t('risks.clear')}</button>
    </div>
    <ContractBoard map={map} selected={selected} currentGroupId={inline ? null : activeRiskGroup}
      onGroup={value => updateSelection(current => toggleContractGroup(current, value, all))}
      onInspect={value => {
        if (inline) {
          setActiveRiskGroup(value.id);
          setRiskCanvasOpen(true);
        } else {
          openRisks(value.id);
        }
      }} />
    {inline && <button type="button" className="ghost btn-sm" aria-haspopup="dialog"
      onClick={() => setDialog('modifiers')}>{t('risks.activeModifiers')}</button>}
  </section>;

  const renderModifiers = () => <>
      {active.length ? <ul className={styles.activeList}>
        {ccbActiveModifierSummaries(active, names, lang).map(summary => {
          const icon = all.find(contract => contract.id === summary.id)?.icon;
          return <li key={summary.id}>
            {icon && <CcbGlyph kind="runeicon" id={icon} className={styles.categoryGlyph} />}
            <span className={styles.points}>▲{summary.score}</span>
            <span>{summary.text}{summary.unmodeled && <small className={styles.note}>{t('risks.outside')}</small>}</span>
          </li>;
        })}
        {map.groups.filter(value => value.bonus && groupComplete(value, selected)).map(value => <li key={value.id}>
          <span className={styles.points}>▲+{value.bonus}</span><span>{t('risks.bonusLine', { group: ccbGroupName(value, lang, rotationLabel) })}</span>
        </li>)}
      </ul> : <p className={styles.empty}>{t('risks.none')}</p>}
      <details className={styles.source}>
        <summary>{t('risks.notes')}</summary>
        <p>{t('risks.sourceNote')}</p>
        <p>{t('risks.bonusNote')}</p>
        <a className="ghost btn-sm" href={source} target="_blank" rel="noreferrer">{t('risks.viewSource')}</a>
        {!!active.length && <ul>{active.map(contract => <li key={contract.id} lang="zh-CN">
          <strong>{contract.name}</strong> {resolvedDescription(contract)}
        </li>)}</ul>}
      </details>
    </>;

  return <main className={styles.workspace} data-mode={mode}>
    {matrixMode ? <MatrixHub batches={matrix} batchId={season.id} stageId={map.id}
      onStage={value => { setMap(value); setEnemy(null); }}
      onBatch={value => {
        if (value === seasonId) return;
        const nextStage = matrix.find(row => row.id === value)?.stages[0];
        setSeason(value);
        if (nextStage) setMap(nextStage.id);
        setEnemy(null);
      }} />
    : <SeasonHub seasons={seasons} season={season} map={map} onMap={value => {
      setMap(value); setEnemy(null);
    }} onSeason={value => {
      const next = seasons.find(row => row.id === value);
      if (!next || value === seasonId) return;
      const nextMap = next.maps.find(row => row.main) ?? next.maps[0];
      setSeason(value);
      if (nextMap) setMap(nextMap.id);
      setEnemy(null);
    }} />}
    <div className={styles.workspaceBar}>
      <div className={styles.mapIdentity}>
        {map.logo && <CcbGlyph kind="stagelogo" id={map.logo} className={styles.categoryGlyph} />}
        <div>
          <h2 className="entity-title entity-title-sm">{mapDisplayName}</h2>
          <span className={styles.kicker}>{matrixStage ? `${m('batch', { number: season.number })} · ${matrixStage.code}` : t('seasonLabel', { number: season.number })} · {areaDisplayName}</span>
        </div>
      </div>
      <nav className={styles.sectionNav} aria-label={t('nav.jump')}>
        <a href="#ccb-battlefields" className={styles.sectionLink} aria-current={activeSection === 'ccb-battlefields' ? 'location' : undefined}>{matrixMode ? m('stagesJump') : t('nav.battlefields')}</a>
        {matrixMode && <a href="#ccb-indicators" className={styles.sectionLink} aria-current={activeSection === 'ccb-indicators' ? 'location' : undefined}>{t('nav.indicators')}</a>}
        <a href="#ccb-stage" className={styles.sectionLink} aria-current={activeSection === 'ccb-stage' ? 'location' : undefined}>{t('nav.stage')}</a>
        <a href="#ccb-enemies" className={styles.sectionLink} aria-current={activeSection === 'ccb-enemies' ? 'location' : undefined}>{t('nav.enemies')}</a>
        <a href="#ccb-squad" className={styles.sectionLink} aria-current={activeSection === 'ccb-squad' ? 'location' : undefined}>{t('nav.operators')}</a>
        <a href="#ccb-guides" className={styles.sectionLink} aria-current={activeSection === 'ccb-guides' ? 'location' : undefined}>{t('nav.guides')}</a>
      </nav>
      <div className={styles.workspaceActions}>
        {!matrixMode && <button type="button" className={`ghost btn-sm ${styles.mobileRisks}`} aria-haspopup="dialog" onClick={() => openRisks(null)}>{t('risks.title')}</button>}
        <button type="button" className="ghost btn-sm" aria-haspopup="dialog" onClick={() => setDialog('presets')}>{t('presets.button')}</button>
        <div className={styles.riskReadout}>
          <span className={styles.kicker}>{matrixMode ? m('score') : t('risks.totalRisk')}</span>
          <output aria-label={matrixMode ? m('score') : t('risks.score')} aria-live="polite">{matrixMode ? '' : '▲ '}{score}</output>
          <span className={styles.groupScore}> / {max}</span>
        </div>
      </div>
    </div>

    {matrixStage && <div id="ccb-indicators" className={styles.sectionAnchor}>
      <MatrixBoard key={matrixStage.id} stage={matrixStage} selected={selected}
        onToggle={id => updateSelection(current => toggleIndicator(matrixStage, current, id))}
        onClear={() => updateSelection(() => initial)} />
    </div>}

    <div id="ccb-stage" ref={stage} tabIndex={-1} className={`${styles.stageBand} ${matrixMode || riskCanvasOpen ? styles.fullWidth : ''}`}>
      {!matrixMode && riskCanvasOpen ? (
        <RiskCanvas
          key={identity}
          map={map}
          names={names}
          selected={selected}
          score={score}
          max={max}
          activeGroupId={activeRiskGroup}
          onSelectGroup={setActiveRiskGroup}
          onSelect={contract => updateSelection(current => toggleContract(current, contract, all))}
          onClear={() => updateSelection(() => [])}
          onOpenModifiers={() => setDialog('modifiers')}
          onBack={() => {
            const targetGroup = map.groups.find(group => group.id === activeRiskGroup);
            setRiskCanvasOpen(false);
            if (targetGroup) {
              const targetLabel = t('risks.viewGroup', { group: ccbGroupName(targetGroup, lang, rotationLabel) });
              requestAnimationFrame(() => {
                const selector = `[aria-label="${CSS.escape(targetLabel)}"]`;
                document.querySelector<HTMLButtonElement>(selector)?.focus({ preventScroll: true });
              });
            }
          }}
        />
      ) : (
        <>
          {!matrixMode && (
            <div className={styles.riskRailShell}>
              <aside className={`panel ${styles.riskRail}`}>{renderRiskBoard(true)}</aside>
              <button
                type="button"
                className={`btn-bare ${styles.canvasHandle}`}
                data-ccb-canvas-handle
                aria-label={t('canvas.expand')}
                aria-expanded={false}
                title={t('canvas.expandTitle')}
                onClick={() => setRiskCanvasOpen(true)}
              >
                <span className={styles.canvasHandleIcon} aria-hidden="true">»</span>
                <span className={styles.canvasHandleText}>{t('canvas.handle')}</span>
              </button>
            </div>
          )}
          <div className={styles.stageAnchor} data-ccb-stage-pane>
            <BattleplanStage
              map={map}
              contracts={active}
              stageTileLegend={stageTileLegend}
              stageRules={stageRules}
              onOpenMap={() => setDialog('map')}
            />
          </div>
        </>
      )}
    </div>

    <EnemyComparison
      enemies={enemies}
      variants={details?.variants ?? []}
      activeContracts={active}
      hiddenGroups={hiddenGroups}
      activeEnemyId={enemy?.id ?? null}
      hasDetails={Boolean(details)}
      onInspect={id => {
        setEnemy(id);
        setDialog('enemy');
      }}
    />

    <div id="ccb-squad" ref={squad} className={styles.squadAnchor} tabIndex={-1}>
      <OperatorComparison
        operators={operators}
        icons={operatorIcons ?? {}}
        contracts={active}
        onTeamDeployChange={handleTeamDeployChange}
        presetBoard={dialog === 'presets' ? {
          mode, matrix: matrixMode ? matrix : undefined,
          seasons, currentRisks: { seasonId: season.id, mapId: map.id, contracts: selected },
          onLoadRisks: loadRisks, onClose: close,
        } : null}
      />
    </div>

    <BattleplanGuides
      stageId={map.id}
      mode={mode}
      seasonNumber={season.number}
      seasonName={season.name}
      mapName={map.name}
      displayMapName={mapDisplayName}
      stageCode={matrixStage?.code}
      isMainMap={mode === 'ccb' ? Boolean(map.main) : undefined}
      otherMapNames={season.maps.filter(row => row.id !== map.id).map(row => row.name)}
      otherStageCodes={matrixMode
        ? (matrix.find(row => row.id === season.id)?.stages.filter(row => row.id !== map.id).map(row => row.code) ?? [])
        : undefined}
    />

    {dialog === 'map' && details && <BattleplanDialog wide label={`${mapDisplayName}: ${t('stage.map')}`} onClose={close}>
      <BattleplanStageDetails map={map} contracts={active} />
    </BattleplanDialog>}
    {dialog === 'risks' && <BattleplanDialog label={t('risks.title')} className={styles.risksDialog} onClose={close}
      focusSection={activeRiskGroup === null ? null : riskSection(activeRiskGroup)}
      headerAction={<>
        <output aria-label={t('risks.sheetScore')} aria-live="polite" className={styles.groupScore}>▲ {score} / {max}</output>
        <button type="button" className="ghost btn-sm" onClick={() => jumpToDialogSection(RISK_CATEGORIES)}>{t('risks.categories')}</button>
      </>}>
      {renderRiskBoard(false)}
      <details className={styles.source}><summary>{t('risks.activeModifiers')}</summary>{renderModifiers()}</details>
      <div className={styles.groups}>
        {map.groups.map(group => <ContractTree key={group.id} group={group} names={names} selected={selected} current={group.id === activeRiskGroup}
          sectionId={riskSection(group.id)} onSelect={contract => updateSelection(current => toggleContract(current, contract, all))} />)}
      </div>
    </BattleplanDialog>}
    {dialog === 'modifiers' && <BattleplanDialog label={t('risks.activeModifiers')} onClose={close}>{renderModifiers()}</BattleplanDialog>}
    {dialog === 'enemy' && enemy && enemyStats && <BattleplanDialog label={enemyDisplayName} onClose={close}>
      <div className={styles.row}>
        {enemy.icon && <ContentImg src={enemy.icon} width={52} height={52} alt="" />}
        <button type="button" className="ghost btn-sm" onClick={() => { setHandbook(enemy); close(); }}>{t('enemies.handbook')}</button>
      </div>
      {!fielded(enemy) && <p className={styles.warning}>{t('enemies.conditional')}</p>}
      {replacement && <p className={styles.warning}>{t('enemies.replacedBy', { enemy: replacementDisplayName })}</p>}
      {replacedId !== enemy.id && !replacement && <p className={styles.warning}>{t('enemies.replacementUnavailable')}</p>}
      <StatComparison label={t('stats.comparisonLabel', { name: enemyDisplayName })} original={enemy.stats} modified={enemyStats} />
      <p className={styles.note}>{t('enemies.baselineNote')}</p>
    </BattleplanDialog>}
    {handbook && <EnemyRecord slug={handbook.slug} name={ccbEnemyName(handbook, lang)} onClose={() => setHandbook(null)} />}
  </main>;
}

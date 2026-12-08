import { useContext } from 'react';
import { ContentArt } from '@/components/content/ContentImage';
import { ccbMapName } from '@/lib/ccb/localization';
import { stageModifiers } from '@/lib/ccb/modifiers';
import type { BattleplanMap, CcbStageStats, Contract, MapDetails } from '@/lib/ccb/types';
import type { StageRules } from '@/components/stages/StageDetailPanel';
import { SiteTextContext, useSiteText } from '@/lib/i18n/useSiteText';
import BattleplanMapView from './BattleplanMapView';
import StageView from './StageView';
import { CCB_TEXT } from './strings';
import { formatStatValue, statChange } from './StatComparison';
import styles from './BattleplanStage.module.css';

interface StageProps {
  map: BattleplanMap & { details: MapDetails | null };
  contracts: readonly Contract[];
}

const STAGE_STATS = [
  { stat: 'initialDp', labelKey: 'stage.initialDp', icon: 'cost' },
  { stat: 'dpRecovery', labelKey: 'stage.dpRecovery', icon: 'redeploy' },
  { stat: 'deployment', labelKey: 'stage.deployLimit', icon: 'squad' },
  { stat: 'life', labelKey: 'stage.life', icon: 'life' },
  { stat: 'squadSize', labelKey: 'stage.squadLimit', icon: 'squad' },
] as const;

function StageFacts({ details, modified, blocked }: { details: MapDetails | null; modified: CcbStageStats; blocked: ReadonlySet<string> }) {
  const t = useSiteText(CCB_TEXT);
  if (!details && !blocked.size && !STAGE_STATS.some(({ stat }) => modified[stat] != null)) return null;
  const layout = details?.layout;
  const counts = { ground: 0, high: 0 };
  if (layout) {
    for (const location of blocked) {
      const [row, col] = location.split(',').map(Number);
      const tile = layout.tileLegend[layout.tileGrid[row]?.[col]];
      if (tile) counts[tile.height === 'high' ? 'high' : 'ground']++;
    }
  }
  const byHeight = [counts.ground ? t('stage.blockedGround', { count: counts.ground }) : '', counts.high ? t('stage.blockedHigh', { count: counts.high }) : ''].filter(Boolean);
  const blockedDetail = counts.ground + counts.high === blocked.size ? byHeight.join(', ') : t('stage.terrainUnknown');

  return <dl className={styles.facts} aria-label={t('stage.modifiers')}>
    {STAGE_STATS.map(({ stat, labelKey, icon }) => {
      const baseline = details?.battle[stat] ?? null;
      const value = modified[stat] ?? null;
      const change = statChange(baseline, value);
      return <div key={stat}>
        <dt>
          <ContentArt src={`/stat-icons/${icon}.webp`} className={`mode-mark ${styles.factIcon}`} aria-hidden="true" />
          <span>{t(labelKey)}</span>
        </dt>
        <dd>
          <strong>{formatStatValue(value)}</strong>
          {change && <small className={change.direction}><span className="visually-hidden">{t('stage.changePrefix')}</span>{change.text}</small>}
        </dd>
      </div>;
    })}
    <div className={styles.blockedFact}>
      <dt>
        <svg aria-hidden="true" viewBox="0 0 16 16" className={`${styles.factIcon} ${styles.legendSwatch}`} data-active={blocked.size > 0 || undefined}>
          <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        </svg>
        <span>{t('stage.blockedTiles')}</span>
      </dt>
      <dd aria-live="polite">
        <strong>{blocked.size}</strong>
        <small>{blockedDetail}</small>
      </dd>
    </div>
  </dl>;
}

function MapFigure({ map, blocked, onOpen, detail = false }: {
  map: StageProps['map'];
  blocked: ReadonlySet<string>;
  onOpen?: () => void;
  detail?: boolean;
}) {
  const t = useSiteText(CCB_TEXT);
  const { lang } = useContext(SiteTextContext);
  const mapName = ccbMapName(map, lang);
  const details = map.details;
  const layout = details?.layout;
  const image = details && (layout || details.preview || (detail && details.fullPreview))
    ? <BattleplanMapView name={mapName} details={details} blocked={blocked} inline={!detail} /> : null;
  return <figure className={detail ? styles.fullMap : styles.map}>
    {image && onOpen ? <button className={`btn-bare ${styles.open}`} type="button" aria-haspopup="dialog"
      aria-label={t('stage.mapOpen', { map: mapName })} onClick={onOpen}>
      {image}<span className={styles.enlarge} aria-hidden="true">⤢</span>
    </button> : image ?? <p className={styles.note}>{details ? t('stage.mapUnavailable') : t('stage.noStage')}</p>}
  </figure>;
}

export default function BattleplanStage({
  map,
  contracts,
  stageTileLegend,
  stageRules,
  onOpenMap,
}: StageProps & {
  stageTileLegend?: unknown;
  stageRules?: StageRules;
  onOpenMap?: () => void;
}) {
  const t = useSiteText(CCB_TEXT);
  const { lang } = useContext(SiteTextContext);
  const mapName = ccbMapName(map, lang);
  const { battle, blocked } = stageModifiers(map.details?.battle, contracts);
  const inlinePlayer = Boolean(map.details && stageTileLegend !== undefined);
  const layout = map.details?.layout;
  const counts = { ground: 0, high: 0 };
  if (layout) {
    for (const location of blocked) {
      const [row, col] = location.split(',').map(Number);
      const tile = layout.tileLegend[layout.tileGrid[row]?.[col]];
      if (tile) counts[tile.height === 'high' ? 'high' : 'ground']++;
    }
  }
  const byHeight = [counts.ground ? t('stage.blockedGround', { count: counts.ground }) : '', counts.high ? t('stage.blockedHigh', { count: counts.high }) : ''].filter(Boolean);
  const blockedDetail = counts.ground + counts.high === blocked.size ? byHeight.join(', ') : t('stage.terrainUnknown');
  const dpRecoveryChange = statChange(map.details?.battle.dpRecovery ?? null, battle.dpRecovery ?? null);
  const deployChange = statChange(map.details?.battle.deployment ?? null, battle.deployment ?? null);
  const squadChange = statChange(map.details?.battle.squadSize ?? null, battle.squadSize ?? null);

  return <section className={`panel op-section ${styles.stage}`} aria-label={t('stage.sectionLabel', { map: mapName })}>
    <div className={styles.head}>
      <h2 className="section-title">{t('stage.title')}</h2>
      {inlinePlayer && (
        <dl className={styles.metaStrip} aria-label={t('stage.modifiers')}>
          <div>
            <dt>{t('stage.dpRecovery')}</dt>
            <dd>
              <strong>{formatStatValue(battle.dpRecovery ?? null)}</strong>
              {dpRecoveryChange && <small className={dpRecoveryChange.direction}>{dpRecoveryChange.text}</small>}
            </dd>
          </div>
          <div>
            <dt>{t('stage.deployLimit')}</dt>
            <dd>
              <strong>{formatStatValue(battle.deployment ?? null)}</strong>
              {deployChange && <small className={deployChange.direction}>{deployChange.text}</small>}
            </dd>
          </div>
          <div>
            <dt>{t('stage.squadLimit')}</dt>
            <dd>
              <strong>{formatStatValue(battle.squadSize ?? null)}</strong>
              {squadChange && <small className={squadChange.direction}>{squadChange.text}</small>}
            </dd>
          </div>
          <div className={styles.blockedMeta}>
            <dt>{t('stage.blockedTiles')}</dt>
            <dd aria-live="polite">
              <strong>{blocked.size}</strong>
              <small>{blockedDetail}</small>
            </dd>
          </div>
        </dl>
      )}
    </div>
    {inlinePlayer ? (
      <div className={styles.playerWrap}>
        <StageView slug={map.stage} tileLegend={stageTileLegend} rules={stageRules} embedded />
      </div>
    ) : (
      <div className={styles.stageGrid}>
        <MapFigure map={map} blocked={blocked} onOpen={onOpenMap} />
        <StageFacts details={map.details} modified={battle} blocked={blocked} />
      </div>
    )}
  </section>;
}

export function BattleplanStageDetails({ map, contracts }: StageProps) {
  const { battle, blocked } = stageModifiers(map.details?.battle, contracts);
  return <div className={styles.details}>
    <MapFigure map={map} blocked={blocked} detail />
    <StageFacts details={map.details} modified={battle} blocked={blocked} />
  </div>;
}

import { useContext, useMemo } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import { ccbEnemyName } from '@/lib/ccb/localization';
import { modifiedStats, replacementId } from '@/lib/ccb/modifiers';
import type { BattleplanEnemy, Contract } from '@/lib/ccb/types';
import { SiteTextContext, useSiteText } from '@/lib/i18n/useSiteText';
import { StatGlyph, formatStatValue, statChange } from './StatComparison';
import { CCB_TEXT } from './strings';
import shared from './Battleplan.module.css';
import styles from './EnemyComparison.module.css';
import { useOfficialEnemyStageNames } from '@/lib/i18n/useOfficialRecordNames';

const ENEMY_COLUMNS: readonly { key: string; labelKey: keyof typeof CCB_TEXT.messages; unit?: 's' | '%' }[] = [
  { key: 'hp', labelKey: 'stats.hp' },
  { key: 'atk', labelKey: 'stats.atk' },
  { key: 'def', labelKey: 'stats.def' },
  { key: 'res', labelKey: 'stats.res' },
  { key: 'interval', labelKey: 'stats.interval', unit: 's' },
  { key: 'moveSpeed', labelKey: 'stats.speed' },
  { key: 'weight', labelKey: 'stats.weight' },
  { key: 'physicalTaken', labelKey: 'stats.phys', unit: '%' },
  { key: 'artsTaken', labelKey: 'stats.arts', unit: '%' },
];

export default function EnemyComparison({
  enemies,
  variants,
  activeContracts,
  hiddenGroups,
  activeEnemyId,
  hasDetails,
  onInspect,
}: {
  enemies: readonly BattleplanEnemy[];
  variants: readonly BattleplanEnemy[];
  activeContracts: Contract[];
  hiddenGroups: ReadonlySet<string>;
  activeEnemyId: string | null;
  hasDetails: boolean;
  onInspect: (enemyId: string) => void;
}) {
  const t = useSiteText(CCB_TEXT);
  const { lang } = useContext(SiteTextContext);
  // A row without its own name in the reader's language (the Holographic Combat Matrix's carry
  // none) takes the game's name by the enemy's slug, else its English.
  const officialEnemies = useOfficialEnemyStageNames(true);
  const enemyName = (enemy: Parameters<typeof ccbEnemyName>[0] & { slug?: string }) => {
    const own = ccbEnemyName(enemy, lang);
    return own !== enemy.name ? own : officialEnemies.enemy(enemy.slug) ?? enemy.name;
  };
  const rows = useMemo(
    () =>
      enemies.map(row => {
        const fielded = !row.conditional || !row.hiddenGroups.length || row.hiddenGroups.some(id => hiddenGroups.has(id));
        const replaced = replacementId(row.id, activeContracts);
        const variant = replaced !== row.id ? variants.find(item => item.id === replaced) : undefined;
        const combat = variant ?? row;
        const modified = modifiedStats(combat.stats, activeContracts, { side: 'enemy', id: combat.id });
        return { row, fielded, variant, combat, modified };
      }),
    [enemies, variants, activeContracts, hiddenGroups],
  );

  return (
    <section id="ccb-enemies" className={`panel op-section ${styles.enemies}`} aria-label={t('enemies.sectionLabel')}>
      <div className={styles.head}>
        <h2 className="section-title">{t('enemies.title')}</h2>
        <span className={styles.count} role="status">
          {enemies.length}
          <span className="visually-hidden">{t('enemies.countSuffix')}</span>
        </span>
      </div>
      {rows.length ? (
        <table className={styles.table} aria-label={t('enemies.tableLabel')} role="table">
          <thead className={styles.heading} role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">{t('enemies.column')}</th>
              {ENEMY_COLUMNS.map(({ key, labelKey, unit }) => {
                const label = t(labelKey);
                return (
                  <th key={key} scope="col" role="columnheader">
                    <span className={styles.columnLabel}>
                      <StatGlyph stat={key} />
                      {unit ? `${label} (${unit})` : label}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className={styles.body} role="rowgroup">
            {rows.map(({ row, fielded, variant, combat, modified }) => {
              const displayName = enemyName(row);
              const variantName = variant ? enemyName(variant) : null;
              return (
                <tr
                  key={row.id}
                  className={styles.row}
                  data-active={row.id === activeEnemyId || undefined}
                  data-off={!fielded || undefined}
                  role="row"
                >
                  <th scope="row" role="rowheader">
                    <button
                      type="button"
                      className={`btn-bare ${styles.enemyButton}`}
                      aria-label={displayName}
                      aria-haspopup="dialog"
                      title={fielded ? displayName : `${displayName} · ${t('enemies.conditional')}`}
                      onClick={() => onInspect(row.id)}
                    >
                      {combat.icon ? (
                        <ContentImg className={styles.portrait} src={combat.icon} alt="" width={40} height={40} />
                      ) : (
                        <span className={styles.blank}>{displayName[0]}</span>
                      )}
                      <span className={styles.identity}>
                        <span className={styles.name}>{displayName}</span>
                        {variantName && <span className={styles.meta}>{t('enemies.replacedBy', { enemy: variantName })}</span>}
                        {!fielded && <span className={styles.meta}>{t('enemies.conditional')}</span>}
                      </span>
                    </button>
                  </th>
                  {ENEMY_COLUMNS.map(({ key, labelKey, unit }) => {
                    const originalVal = row.stats[key] ?? null;
                    const modifiedVal = modified[key] ?? null;
                    const change = statChange(originalVal, modifiedVal);
                    return (
                      <td role="cell" className={styles.metric} key={key}>
                        <span className={styles.mobileLabel} aria-hidden="true">{t(labelKey)}</span>
                        <span>{formatStatValue(modifiedVal)}{unit && modifiedVal !== null && <span className={styles.mobileUnit} aria-hidden="true">{unit}</span>}</span>
                        <small className={change?.direction} aria-hidden={!change}>
                          {change?.text}
                        </small>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <p className={shared.empty}>{hasDetails ? t('enemies.empty') : t('stage.noStage')}</p>
      )}
    </section>
  );
}

import { useMemo } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import { modifiedStats, replacementId } from '@/lib/ccb/modifiers';
import type { BattleplanEnemy, Contract } from '@/lib/ccb/types';
import { StatGlyph, formatStatValue, statChange } from './StatComparison';
import { CCB_TEXT as T } from './strings';
import shared from './Battleplan.module.css';
import styles from './EnemyComparison.module.css';

const ENEMY_COLUMNS = [
  { key: 'hp', label: 'HP' },
  { key: 'atk', label: 'ATK' },
  { key: 'def', label: 'DEF' },
  { key: 'res', label: 'RES' },
  { key: 'interval', label: 'Interval (s)' },
  { key: 'moveSpeed', label: 'Speed' },
  { key: 'weight', label: 'Weight' },
  { key: 'physicalTaken', label: 'Phys (%)' },
  { key: 'artsTaken', label: 'Arts (%)' },
] as const;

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
    <section id="ccb-enemies" className={`panel op-section ${styles.enemies}`} aria-label={T.enemies}>
      <div className={styles.head}>
        <h2 className="section-title">Enemies</h2>
        <span className={styles.count} role="status">
          {enemies.length}
          <span className="visually-hidden"> enemies</span>
        </span>
        {activeEnemyId && (
          <button
            className="ghost btn-sm"
            type="button"
            aria-haspopup="dialog"
            onClick={() => onInspect(activeEnemyId)}
          >
            Enemy stats
          </button>
        )}
      </div>
      {rows.length ? (
        <table className={styles.table} aria-label="Enemy stat comparison" role="table">
          <thead className={styles.heading} role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">Enemy</th>
              {ENEMY_COLUMNS.map(({ key, label }) => (
                <th key={key} scope="col" role="columnheader">
                  <span className={styles.columnLabel}>
                    <StatGlyph stat={key} />
                    {label}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className={styles.body} role="rowgroup">
            {rows.map(({ row, fielded, variant, combat, modified }) => (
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
                    aria-label={row.name}
                    aria-haspopup="dialog"
                    title={fielded ? row.name : `${row.name} · ${T.conditional}`}
                    onClick={() => onInspect(row.id)}
                  >
                    {combat.icon ? (
                      <ContentImg className={styles.portrait} src={combat.icon} alt="" width={40} height={40} />
                    ) : (
                      <span className={styles.blank}>{row.name[0]}</span>
                    )}
                    <span className={styles.identity}>
                      <span className={styles.name}>{row.name}</span>
                      {variant && <span className={styles.meta}>Replaced by {variant.name}</span>}
                      {!fielded && <span className={styles.meta}>{T.conditional}</span>}
                    </span>
                  </button>
                </th>
                {ENEMY_COLUMNS.map(({ key, label }) => {
                  const originalVal = row.stats[key] ?? null;
                  const modifiedVal = modified[key] ?? null;
                  const change = statChange(originalVal, modifiedVal);
                  return (
                    <td role="cell" className={styles.metric} key={key}>
                      <span className={styles.mobileLabel} aria-hidden="true">{label}</span>
                      <span>{formatStatValue(modifiedVal)}</span>
                      <small className={change?.direction} aria-hidden={!change}>
                        {change?.text}
                      </small>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className={shared.empty}>{hasDetails ? 'No enemy records are available for this map.' : T.noStage}</p>
      )}
    </section>
  );
}

import { memo, useMemo } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import { groupSpawnPaths } from '@/lib/stages/spawnPaths';
import type { PlaybackSpawn } from '@/lib/stages/stagePlayback';
import type { StageEnemyDetail } from '@/lib/stages/stageTypes';
import styles from './SpawnPaths.module.css';

const TEXT = {
  title: 'Spawns by path',
  help: 'Select a path to jump to the first spawn. Counts include later spawns on that path.',
  button: (number: number, enemy: string, count: number, time: string) =>
    `Path ${number}, ${enemy} ×${count}, first spawn ${time}`,
};

export interface PathFocus {
  routeIndex: number;
  number: number;
  enemy: string;
  at: number;
}

export default memo(function SpawnPaths({ spawns, enemies, focus, select }: {
  spawns: readonly PlaybackSpawn[];
  enemies: Record<string, StageEnemyDetail>;
  focus: PathFocus | null;
  select: (path: PathFocus | null, button?: HTMLButtonElement) => void;
}) {
  const groups = useMemo(() => groupSpawnPaths(spawns), [spawns]);
  return <details className={styles.details} onToggle={event => {
    if (!event.currentTarget.open) select(null);
  }}>
    <summary>{TEXT.title}</summary>
    <p className="hint">{TEXT.help}</p>
    <div className={styles.list}>
      {groups.map(({ enemy, enemyId, first, count, paths }) => {
        const id = enemyId ?? enemy;
        const icon = enemies[id]?.icon;
        const time = Number(first.toFixed(3)) + 's';
        return <div key={id + '/' + first} className={styles.row}>
          <span className={styles.time}>{time}</span>
          <span className={styles.enemy}>
            {icon && <ContentImg src={icon} alt="" width={26} height={26} />}
            <span>{enemy} <strong>×{count}</strong></span>
          </span>
          <div className={styles.paths}>
            {paths.map(({ number, routeIndex, count }) => {
              const pressed = focus?.routeIndex === routeIndex && focus.enemy === id;
              return <button type="button" key={routeIndex} className="filter-chip"
                aria-label={TEXT.button(number, enemy, count, time)} aria-pressed={pressed}
                onClick={event => select(pressed ? null : { number, routeIndex, enemy: id, at: first }, event.currentTarget)}>
                {number}{paths.length > 1 && count > 1 && <small>×{count}</small>}
              </button>;
            })}
          </div>
        </div>;
      })}
    </div>
  </details>;
});

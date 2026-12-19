import type { EnemyPreset } from './enemyTargets';

// Older published page snapshots predate the encounter fields.
// Check the set, since an individual level can legitimately omit fields.
export async function withEnemyMotion(enemies: EnemyPreset[], load: () => Promise<EnemyPreset[]>) {
  if (!enemies.length || enemies.some(e => e.levels.some(level => level.stunImmune != null)))
    return enemies;
  const presets = new Map((await load()).map(e => [e.id, e.levels]));
  return enemies.map(enemy => {
    const current = presets.get(enemy.id);
    if (!current) return enemy;
    return { ...enemy, levels: enemy.levels.map(level => {
      const match = current.find(l => l.level === level.level);
      if (!match) return level;
      const motion = { ...level };
      for (const key of ['moveSpeed', 'massLevel', 'frozenImmune', 'stunImmune'] as const)
        if (level[key] == null && match[key] != null) Object.assign(motion, { [key]: match[key] });
      return motion;
    }) };
  });
}

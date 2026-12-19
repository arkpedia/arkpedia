import type { EnemyPreset } from './enemyTargets';

// Legacy snapshots can contain only an enemy ID. Preserve those entries
// without reading the shipped table when no level can be matched.
function hasLevels(enemy: EnemyPreset) {
  return typeof enemy?.id === 'string' && Array.isArray(enemy.levels)
    && enemy.levels.some(row => Number.isInteger(row?.level));
}

// Keep the published props intact, but only offer levels the calculator
// can actually use. A damaged row need not hide its valid siblings.
export function selectableEnemies(enemies: EnemyPreset[]) {
  return enemies.flatMap(enemy => {
    if (!hasLevels(enemy) || typeof enemy.name !== 'string') return [];
    const levels = enemy.levels.filter(row => Number.isInteger(row?.level)
      && ['Grunt', 'Elite', 'Boss'].includes(row.tier) && Number.isFinite(row.def) && Number.isFinite(row.res));
    if (!levels.length) return [];
    return levels.length === enemy.levels.length ? enemy : { ...enemy, levels };
  });
}

// Older published page snapshots predate the encounter fields.
// Check the set, since an individual level can legitimately omit fields.
export async function withEnemyMotion(enemies: EnemyPreset[], load: () => Promise<EnemyPreset[]>) {
  if (!enemies.some(hasLevels) || enemies.some(e => hasLevels(e) && e.levels.some(level => level?.stunImmune != null)))
    return enemies;
  const presets = new Map((await load()).filter(hasLevels).map(e => [e.id, e.levels]));
  return enemies.map(enemy => {
    if (!hasLevels(enemy)) return enemy;
    const current = presets.get(enemy.id);
    if (!current) return enemy;
    return { ...enemy, levels: enemy.levels.map(level => {
      if (!Number.isInteger(level?.level)) return level;
      const match = current.find(l => l?.level === level.level);
      if (!match) return level;
      const motion = { ...level };
      for (const key of ['moveSpeed', 'massLevel', 'frozenImmune', 'stunImmune'] as const)
        if (level[key] == null && match[key] != null) Object.assign(motion, { [key]: match[key] });
      return motion;
    }) };
  });
}

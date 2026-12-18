import type { Build, BuildResult } from './build';
import { emptyQuery, readLoadout, writeLoadout } from './loadout';
import type { OperatorBuildProps } from './pageData';
import { nameLimit } from '@/lib/account/endfieldLoadouts';
export { loadoutKey, nameLimit } from '@/lib/account/endfieldLoadouts';
export interface Snapshot { name: string; build: Build; encoded?: string }

// The share-link codec already handles retired equipment, incompatible weapons and rank limits.
// Save only its IDs and numbers. Always recompute stats against the currently loaded game data.
export function packLoadouts(entries: Snapshot[], unavailable: unknown[] = []) {
  return JSON.stringify([...entries.map(({ name, build, encoded }) =>
    [name, encoded ?? new URLSearchParams(writeLoadout(build)).toString()]), ...unavailable]);
}

export function unpackLoadouts(raw: string | null, props: OperatorBuildProps) {
  const items: Snapshot[] = [], unavailable: unknown[] = [];
  if (raw === null) return { items, unavailable };
  const rows: unknown = JSON.parse(raw);
  if (!Array.isArray(rows)) throw new Error('Invalid loadout list');
  for (const row of rows) {
    if (!Array.isArray(row) || typeof row[0] !== 'string' || typeof row[1] !== 'string') { unavailable.push(row); continue; }
    const query = { ...emptyQuery, ...Object.fromEntries(new URLSearchParams(row[1])) };
    if (!props.operators.some(op => op.id === query.operator)) { unavailable.push(row); continue; }
    items.push({ name: row[0].slice(0, nameLimit), build: readLoadout(props, query), encoded: row[1] });
  }
  return { items, unavailable };
}

// Preserve the order of the sheet. A bonus only present on the saved build must show a loss.
export function compareStats(current: BuildResult['stats'], saved: BuildResult['stats']) {
  const values = new Map(saved.map(row => [row.name, row.value]));
  const stats = current.map(row => {
    const base = values.get(row.name) ?? 0;
    values.delete(row.name);
    return { ...row, base };
  });
  for (const row of saved) if (values.get(row.name)) stats.push({ ...row, value: 0, base: row.value });
  return stats;
}

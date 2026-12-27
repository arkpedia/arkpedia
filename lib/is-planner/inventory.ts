import type { InventoryHit } from './visionInventory';

// The user may scroll. Keep the union of positive identifications until
// review. A missing item is never evidence it was spent or discarded.
export type InventoryReading = InventoryHit & { conflict?: boolean };
export function collectHits(seen: InventoryReading[], frame: InventoryHit[], previous?: InventoryHit[]) {
  const result = new Map(seen.map(hit => [hit.id, hit]));
  for (const hit of frame) {
    const prior = previous?.find(row => row.kind === hit.kind && row.id === hit.id);
    if (previous && !prior) continue;
    const old = result.get(hit.id);
    if (hit.kind === 'movement') {
      if (old?.conflict) continue;
      const count = !previous || prior?.charges === hit.charges ? hit.charges : undefined;
      // Conflicting positive readings need manual review. A count that was
      // previously obscured can be filled by two subsequent clear frames.
      if (old?.charges !== undefined && count !== undefined && old.charges !== count) {
        result.set(hit.id, { ...hit, charges: undefined, conflict: true });
      } else if (!old || count !== undefined) result.set(hit.id, { ...hit, charges: count });
    } else result.set(hit.id, hit);
  }
  return [...result.values()];
}

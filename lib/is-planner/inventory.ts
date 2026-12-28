import { chargeLimit, confirmCharges, setCharges, type FloorDraft, type MovementArtifact } from './floorDraft';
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
    if (hit.material) {
      if (hit.partial && (old?.copies ?? 0) >= (hit.copies ?? 1)) continue;
      if (!previous || prior?.copies === hit.copies) result.set(hit.id, hit);
    } else if (hit.kind === 'movement') {
      if (hit.ownedView && !hit.partial && hit.charges !== undefined && prior?.charges === hit.charges &&
          prior.ownedView && !prior.partial && prior.copies === hit.copies) {
        result.set(hit.id, hit);
        continue;
      }
      if (old?.conflict) continue;
      const count = !previous || prior?.charges === hit.charges ? hit.charges : undefined;
      // Conflicting positive readings need manual review. A count that was
      // previously obscured can be filled by two subsequent clear frames.
      if (old?.charges !== undefined && count !== undefined && old.charges !== count) {
        result.set(hit.id, { ...hit, charges: undefined, conflict: true });
      } else if (!old || count !== undefined) result.set(hit.id, { ...hit, charges: count });
    } else if (hit.suggested && previous && prior?.suggested !== hit.suggested) {
      if (!old) result.set(hit.id, { ...hit, suggested: undefined });
    } else if (!old?.suggested || hit.suggested) result.set(hit.id, hit);
  }
  return [...result.values()];
}

// A single frame never changes the run. Compare context and completeness
// as well as the icon, so a scroll cannot confirm a removal or a lower count.
export function confirmedHits(frame: InventoryHit[], previous: InventoryHit[]) {
  return frame.filter(hit => previous.some(p => p.kind === hit.kind && p.id === hit.id &&
    p.removed === hit.removed && p.ownedView === hit.ownedView && p.partial === hit.partial &&
    p.material === hit.material && p.charges === hit.charges && p.copies === hit.copies &&
    p.suggested === hit.suggested && p.similar === hit.similar && p.variants?.join('/') === hit.variants?.join('/')));
}

interface RunInventory {
  owned: string[];
  recruited?: string[];
  materials?: Record<string, number>;
}

// Merge absolute observations. Returning existing objects on an unchanged
// frame avoids restarting the camera and rerouting on every sample.
export function syncInventory(run: RunInventory, draft: FloorDraft, movement: MovementArtifact[], hits: InventoryHit[]) {
  let { owned, recruited, materials } = run;
  let next = draft;
  const review: InventoryHit[] = [];
  for (const hit of hits) {
    const { id, removed, partial, charges, copies } = hit;
    if (!hit.ownedView || hit.similar || hit.variants?.length || (removed && partial)) {
      review.push(hit);
      continue;
    }
    if (hit.kind === 'operator') {
      if (recruited && removed && recruited.includes(id)) recruited = recruited.filter(key => key !== id);
      if (recruited && !removed && !recruited.includes(id)) recruited = [...recruited, id];
    } else if (hit.kind === 'collectible') {
      if (removed && owned.includes(id)) owned = owned.filter(key => key !== id);
      if (!removed && !owned.includes(id)) owned = [...owned, id];
    } else if (hit.material) {
      if (!materials || copies === undefined || !Number.isInteger(copies) || copies > 10 || copies < 0 ||
          !!removed !== (copies === 0)) continue;
      const before = materials[id] ?? 0;
      if (copies === before || (partial && copies < before)) continue;
      materials = { ...materials };
      if (removed) delete materials[id];
      else materials[id] = copies;
    } else {
      const item = movement.find(entry => entry.id === id);
      if (!item) continue;
      const before = next.uses[id];
      if (charges === undefined || charges > chargeLimit(item) || !!removed !== (charges === 0)) {
        if (before === undefined && !next.unknownUses?.includes(id)) next = setCharges(next, id, undefined);
        review.push(hit);
      } else if (before !== charges && !(partial && before > charges)) {
        next = setCharges(next, id, charges);
      }
    }
  }
  // A camera jump pauses routing until every saved movement item is
  // accounted for. An equipped icon or a partial drawer cannot do that.
  if (next.checkCharges && !next.unknownUses?.length) {
    const verified = hits.filter(hit => hit.kind === 'movement' && !hit.material && hit.ownedView &&
      !hit.partial && hit.charges !== undefined && hit.charges === next.uses[hit.id]);
    if (verified.length && Object.keys(next.uses).every(id => !next.uses[id] || verified.some(hit => hit.id === id))) {
      next = confirmCharges(next);
    }
  }
  return { owned, recruited, materials, draft: next, review };
}

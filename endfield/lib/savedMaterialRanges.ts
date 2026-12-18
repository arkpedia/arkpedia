import { packMaterialRows, readMaterialRows, writeMaterialRows } from '@/lib/account/endfieldMaterials';
import { isResettingBrowserData } from '@/lib/account/resetData';
import { BOARD_SAVE_EVENT } from '@/lib/tier-list/boardKeys';
import type { MaterialKey, MaterialRanges } from './materialCosts';

export type RangeLimits = { key: MaterialKey; min: number; max: number };
export type MaterialEdits = Partial<MaterialRanges>;

const rowKey = (key: MaterialKey, weapon: string) => key === 'weapon' ? 'weapon:' + weapon : key;

export function readMaterialRanges(operator: string, weapon: string, limits: RangeLimits[]) {
  const edits: MaterialEdits = {};
  try {
    const rows = readMaterialRows(localStorage, operator);
    for (const { key, min, max } of limits) {
      const pair = rows[rowKey(key, weapon)];
      if (!pair) continue;
      const [from, to] = pair;
      if (from >= min && from <= to && to <= max) edits[key] = { from, to };
    }
    return { edits, unavailable: false, snapshot: packMaterialRows(rows) };
  } catch { return { edits, unavailable: true, snapshot: undefined }; }
}

// Save locally on every edit. Ask the existing personal-save provider once the reader
// stops typing, even if they already closed the dialog. Only the provider can upload.
let pending: number | undefined;
function requestSync() {
  window.clearTimeout(pending);
  pending = window.setTimeout(() => {
    if (!isResettingBrowserData()) window.dispatchEvent(new Event(BOARD_SAVE_EVENT));
  }, 1200);
}

// Re-read at edit time to preserve other weapons and changes in other tabs.
// A null patch clears only rows belonging to the plan currently on screen.
export function saveMaterialRanges(operator: string, weapon: string, limits: RangeLimits[], patch: MaterialEdits | null) {
  try {
    const rows = readMaterialRows(localStorage, operator);
    let changed = false;
    for (const { key, min, max } of limits) {
      const name = rowKey(key, weapon);
      if (patch === null) {
        if (rows[name]) { delete rows[name]; changed = true; }
      } else {
        const range = patch[key];
        if (range && range.from >= min && range.from <= range.to && range.to <= max &&
          (rows[name]?.[0] !== range.from || rows[name]?.[1] !== range.to)) {
          rows[name] = [range.from, range.to];
          changed = true;
        }
      }
    }
    if (changed) {
      if (!writeMaterialRows(localStorage, operator, rows)) return { unavailable: true, snapshot: undefined };
      requestSync();
    }
    return { unavailable: false, snapshot: packMaterialRows(rows) };
  } catch { return { unavailable: true, snapshot: undefined }; }
}

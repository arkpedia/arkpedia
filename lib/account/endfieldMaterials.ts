// Same representation in local storage, full backups and the private account snapshot.
// Only edited rows exist. Pack a pair as 100 * current + target (levels stop at 90).
// The wire IDs and field codes never depend on the order of the current catalogue.
export const materialKey = 'arkpedia:endfield:materials:v2';
export const MATERIAL_RESTORED_EVENT = 'arkpedia:endfield:materials:restored';
const operatorId = /^chr_[a-zA-Z0-9_]{1,48}$/;
const weaponId = /^wpn_[a-zA-Z0-9_]{1,48}$/;
const fields = [
  ['level', 'l', 1, 90], ['nodes', 'n', 0, 4],
  ['basic', 'a', 1, 12], ['battle', 'b', 1, 12], ['combo', 'c', 1, 12], ['ultimate', 'u', 1, 12],
  ['talent1', 't', 0, 3], ['talent2', 's', 0, 3], ['base1', 'd', 0, 2], ['base2', 'e', 0, 2],
] as const;
type Packed = Record<string, Record<string, number>>;
type Rows = Record<string, [number, number]>;
type Reader = Pick<Storage, 'getItem'>;
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

function validPair(key: string, from: number, to: number) {
  const field = weaponId.test(key) ? fields[0] : fields.find(f => f[1] === key);
  return !!field && Number.isInteger(from) && Number.isInteger(to) && from >= field[2] && from <= to && to <= field[3];
}

export function validMaterials(value: unknown): value is Packed {
  return object(value) && Object.keys(value).length > 0 && Object.entries(value).every(([operator, rows]) =>
    operatorId.test(operator) && object(rows) && Object.keys(rows).length > 0 && Object.entries(rows).every(([key, n]) =>
      typeof n === 'number' && validPair(key, Math.floor(n / 100), n % 100)));
}

// All supported IDs and values are ASCII. Over-limit libraries remain backed up in full.
export function fitsMaterials(value: unknown) {
  return JSON.stringify(value).length <= 48 * 1024;
}

export function packMaterialRows(rows: Record<string, unknown>) {
  const result: Record<string, number> = {};
  for (const [name, pair] of Object.entries(rows)) {
    const key = name.startsWith('weapon:') && weaponId.test(name.slice(7))
      ? name.slice(7) : fields.find(f => f[0] === name)?.[1];
    if (key && Array.isArray(pair) && pair.length === 2 && validPair(key, pair[0], pair[1])) {
      result[key] = pair[0] * 100 + pair[1];
    }
  }
  return result;
}

// Frozen list of operators in the original local-only planner. Never scan other
// browser keys when building an account upload. New operators use v2 directly.
const legacyPrefix = 'arkpedia:endfield:materials:v1:';
const legacyOperators = [
  'chr_0002_endminm', 'chr_0003_endminf', 'chr_0004_pelica', 'chr_0005_chen', 'chr_0006_wolfgd',
  'chr_0007_ikut', 'chr_0009_azrila', 'chr_0011_seraph', 'chr_0012_avywen', 'chr_0013_aglina',
  'chr_0014_aurora', 'chr_0015_lifeng', 'chr_0016_laevat', 'chr_0017_yvonne', 'chr_0018_dapan',
  'chr_0019_karin', 'chr_0020_meurs', 'chr_0021_whiten', 'chr_0022_bounda', 'chr_0023_antal',
  'chr_0024_deepfin', 'chr_0025_ardelia', 'chr_0026_lastrite', 'chr_0027_tangtang', 'chr_0028_wulfa',
  'chr_0029_pograni', 'chr_0030_zhuangfy', 'chr_0031_mifu', 'chr_0032_lizhiyan', 'chr_0033_camille',
  'chr_0034_typhoea', 'chr_0035_liino', 'chr_0036_jsspsi', 'chr_0037_minghe', 'chr_0038_purrche',
  'chr_0039_mimino', 'chr_0040_sweetpie',
];
export const legacyMaterialKeys = legacyOperators.map(id => legacyPrefix + id);

// Collection and export work even before the first visit to the new planner.
// As in v1, ignore malformed local fields independently of the remaining rows.
export function materialSnapshot(storage: Reader): string | null {
  const raw = storage.getItem(materialKey);
  if (raw !== null) return raw;
  const result: Packed = {};
  for (const id of legacyOperators) {
    const old = storage.getItem(legacyPrefix + id);
    if (old === null) continue;
    let rows: unknown;
    try { rows = JSON.parse(old); } catch { continue; }
    if (!object(rows)) continue;
    const packed = packMaterialRows(rows);
    if (Object.keys(packed).length) result[id] = packed;
  }
  return Object.keys(result).length ? JSON.stringify(result) : null;
}

function current(storage: Storage): Packed {
  const raw = materialSnapshot(storage);
  if (raw === null) return {};
  const value: unknown = JSON.parse(raw);
  if (!validMaterials(value)) throw new Error('Invalid Endfield material plans');
  if (storage.getItem(materialKey) === null) {
    storage.setItem(materialKey, raw);
    for (const key of legacyMaterialKeys) storage.removeItem(key);
  }
  return value;
}

export function readMaterialRows(storage: Storage, operator: string): Rows {
  const rows: Rows = {};
  for (const [key, n] of Object.entries(current(storage)[operator] ?? {})) {
    const name = fields.find(f => f[1] === key)?.[0] ?? 'weapon:' + key;
    rows[name] = [Math.floor(n / 100), n % 100];
  }
  return rows;
}

export function writeMaterialRows(storage: Storage, operator: string, rows: Record<string, unknown>) {
  const plans = current(storage);
  const packed = packMaterialRows(rows);
  if (!operatorId.test(operator) || Object.keys(packed).length !== Object.keys(rows).length) {
    throw new Error('Invalid Endfield material ranges');
  }
  if (Object.keys(packed).length) plans[operator] = packed;
  else delete plans[operator];
  if (Object.keys(plans).length) storage.setItem(materialKey, JSON.stringify(plans));
  else {
    // A tab running v1 can have rewritten its key since migration. Removing
    // the last v2 row must not expose that obsolete copy as a fresh import.
    for (const key of legacyMaterialKeys) storage.removeItem(key);
    storage.removeItem(materialKey);
  }
  return true;
}

import { fitsMaterials, legacyMaterialKeys, materialKey, materialSnapshot } from '@/lib/account/endfieldMaterials';
import { compactLoadouts, expandLoadouts, fitsLoadouts, loadoutKey, validCloudLoadouts } from '@/lib/account/endfieldLoadouts';
import { BACKUP_STORES, applyBackup, type ParsedBackup } from '@/lib/account/backup';
import { TIER_LIST_KEY, CHART_KEY, ENDFIELD_TIER_KEY, ENDFIELD_CHART_KEY } from '@/lib/tier-list/boardKeys';
import { parseTierList } from '@/lib/tier-list/state';
import { parseChart } from '@/lib/tier-list/chart';
import { parseAccount, parseOtherAccounts, ACCOUNT_STORAGE_KEY, OTHER_ACCOUNTS_KEY } from '@/lib/account/accountStore';
import { ROSTER_STORAGE_KEY, parseRosterExport } from '@/lib/planner/roster';
import { DEPOT_STORAGE_KEY } from '@/lib/planner/depot';
import { PULL_PLAN_KEY, parsePullPlan } from '@/lib/pulls/plan';
import { PAST_PROGRESS_KEY, parsePastProgress } from '@/lib/pulls/pastProgress';
import { legacyReplyKeys } from '@/lib/story/storyReplies';
import { READER_SETTINGS_KEY, legacyReaderKeys, readerSettingsSnapshot } from '@/lib/story/readerSettings';
import { SETTINGS_KEY, parseSettings } from '@/lib/settings/siteSettings';
import { CLOUD_RESTORED_EVENT } from './events';
import { EDITION_COLOR } from '@/lib/edition/pageDocument';
import { PULL_ARCHIVE_KEY } from '@/lib/account/pullArchive';
import { SaidError } from '@/lib/i18n/said';
import { MUSIC_GAMES_KEY, parseMusicGames } from '@/lib/music/songFilter';
import { forgetHandoversTaken, replacesHandoverLists } from '@/lib/music/musicHandover';

/** Why a save could not be read or sent, by kind (the account page words each: components/account). */
export type CloudDataKind = 'save.nested' | 'save.credentials' | 'save.invalidReward' | 'save.invalidLoadouts' | 'save.loadoutLimit' | 'save.materialLimit' | 'save.invalid' | 'save.tooLarge' | 'save.unsupportedField' | 'save.gamePermission' | 'save.personalPermission' | 'save.invalidSection' | 'save.unreadable';
/** Thrown with one of the kinds above; its text stays the English, which the API sends back. */
export class CloudDataError extends SaidError<CloudDataKind> {}

export type CloudData = Record<string, unknown>;
export const MAX_CLOUD_BYTES = 900_000;
// A closed list, shared by browser and API. Never enumerate localStorage for upload.
export const GAME_KEYS = new Set([ACCOUNT_STORAGE_KEY, OTHER_ACCOUNTS_KEY, ROSTER_STORAGE_KEY, DEPOT_STORAGE_KEY, 'plannerDepotTouched']);
const preferences: Record<string, (v: unknown) => boolean> = {
  [SETTINGS_KEY]: v => !!v && typeof v === 'object',
  theme: v => v === 'light' || v === 'dark',
  'arkpedia-site-server': v => ['en', 'jp', 'kr'].includes(v as string),
  arkpediaMusicAutoplay: v => typeof v === 'boolean',
  musicVolume: v => typeof v === 'number' && v >= 0 && v <= 100,
  arkpediaMusicDataSaver: v => typeof v === 'boolean',
  // Read by nothing since the game choice replaced it (2026-12-15); kept so snapshots that hold
  // it still validate, here and on the server, which re-validates a stored save on every update.
  musicIncludeEndfield: v => typeof v === 'boolean',
  [MUSIC_GAMES_KEY]: v => parseMusicGames(v) !== null,
  musicExcludeCopyrighted: v => typeof v === 'boolean',
};
export const CLOUD_KEYS = [...new Set([...BACKUP_STORES.map(s => s.key).filter(key => key !== PULL_ARCHIVE_KEY), ...Object.keys(preferences)])];
/** Preferences the site stores as a bare string, not JSON: read and written as they are. */
const PLAIN_STRINGS = new Set(['theme', 'arkpedia-site-server', MUSIC_GAMES_KEY]);
const starting = ['startingElite', 'startingLevel', 'startingSkillLevel', 'startingMasteryLevels', 'startingModuleStages'];

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

// Defense in depth for unexpected credential fields in a supported data object.
// Provider identity/session records use a different API and database schema.
export function assertNoCredentials(value: unknown, depth = 0): void {
  if (depth > 35) throw new CloudDataError('save.nested', 'Saved data is nested too deeply.');
  if (!value || typeof value !== 'object') return;
  for (const [key, item] of Object.entries(value)) {
    if (/^(?:email|emailCode|codeToken|authToken|accessToken|refreshToken|idToken|token|password|secret|deviceId|authorization|cookie|__proto__|constructor|prototype)$/i.test(key)) {
      throw new CloudDataError('save.credentials', 'Sign-in credentials are not accepted in cloud saves.');
    }
    assertNoCredentials(item, depth + 1);
  }
}

function personalProjection(key: string, value: unknown): unknown {
  if (key === 'plannerState' && object(value) && object(value.builderStates)) {
    return { selectedNames: value.selectedNames, builderStates: Object.fromEntries(Object.entries(value.builderStates).map(([name, state]) => [name,
      object(state) ? Object.fromEntries(Object.entries(state).filter(([field]) => !starting.includes(field))) : state])) };
  }
  if (key === PULL_PLAN_KEY) {
    const plan = parsePullPlan(JSON.stringify(value));
    // A wallet filled by import is optional game data. A user-edited budget is a plan.
    if (plan.walletFrom) {
      delete plan.monthlyCardUntil;
      Object.assign(plan, { orundum: '', originite: '', permits: '', yellowCerts: '', ...(plan.greenCerts === undefined ? {} : { greenCerts: '' }), monthlyCard: false });
    }
    return { ...plan, walletFrom: '', ticksFrom: '', doneKeys: [], doneEvents: [], annihilationDone: false };
  }
  if (key === PAST_PROGRESS_KEY) {
    const progress = parsePastProgress(JSON.stringify(value));
    if (!progress) throw new CloudDataError('save.invalidReward', 'Invalid reward progress.');
    const importedKeys = new Set(progress.importedDoneKeys ?? []), importedEvents = new Set(progress.importedDoneEvents ?? []);
    // Older snapshots with no provenance cannot safely distinguish manual/imported ticks.
    return { doneKeys: progress.ticksFrom && !progress.importedDoneKeys ? [] : progress.doneKeys.filter(k => !importedKeys.has(k)),
      doneEvents: progress.ticksFrom && !progress.importedDoneEvents ? [] : progress.doneEvents.filter(k => !importedEvents.has(k)),
      annihilationDone: progress.ticksFrom ? false : progress.annihilationDone, ticksFrom: '' };
  }
  return value;
}

/** Validate everything before accepting any write. Unknown stores fail closed. */
export function validateCloudData(input: unknown, gameSync: boolean, personalSync = true): CloudData {
  if (!object(input)) throw new CloudDataError('save.invalid', 'Invalid cloud save.');
  if (new TextEncoder().encode(JSON.stringify(input)).length > MAX_CLOUD_BYTES) throw new CloudDataError('save.tooLarge', 'Cloud saves currently support up to 900 KB. Export a backup before reducing your saved data.');
  assertNoCredentials(input);
  const output: CloudData = {};
  for (const [key, value] of Object.entries(input)) {
    if (!CLOUD_KEYS.includes(key)) throw new CloudDataError('save.unsupportedField', 'Unsupported cloud-save field.');
    if (GAME_KEYS.has(key) && !gameSync) throw new CloudDataError('save.gamePermission', 'Saving imported game data requires your permission.');
    if (!GAME_KEYS.has(key) && !personalSync) throw new CloudDataError('save.personalPermission', 'Saving personal data requires your permission.');
    if (key === loadoutKey) {
      if (!validCloudLoadouts(value)) throw new CloudDataError('save.invalidLoadouts', 'Invalid Endfield loadouts.');
      output[key] = value;
      continue;
    }
    if (key === materialKey && !fitsMaterials(value)) throw new CloudDataError('save.materialLimit', 'Export a backup and reset unused Endfield material plans to get back under 48 KB and resume sync.');
    const store = BACKUP_STORES.find(s => s.key === key);
    if (store ? !store.valid(JSON.stringify(value), value) : !preferences[key]?.(value)) throw new CloudDataError('save.invalidSection', 'A saved section is invalid. Export your browser data and check it before syncing.');
    let clean = value;
    if (key === ACCOUNT_STORAGE_KEY) clean = parseAccount(JSON.stringify(value));
    else if (key === OTHER_ACCOUNTS_KEY) clean = parseOtherAccounts(JSON.stringify(value));
    else if (key === ROSTER_STORAGE_KEY) clean = parseRosterExport(JSON.stringify(value));
    else if (key === PULL_PLAN_KEY) clean = parsePullPlan(JSON.stringify(value));
    else if (key === SETTINGS_KEY) clean = parseSettings(value);
    // Rebuild only the editor state (text, settings and item IDs) on both sides of the API.
    // The editors tolerate older fields, but arbitrary attachments must never travel with them.
    else if (key === TIER_LIST_KEY || key === ENDFIELD_TIER_KEY) clean = parseTierList(JSON.stringify(value));
    else if (key === CHART_KEY || key === ENDFIELD_CHART_KEY) clean = parseChart(JSON.stringify(value));
    // History has its own consent and append-only archive, never a replaceable snapshot. The
    // record's own `pulls` is only its read status now; a snapshot an older build uploaded still
    // carries rows there, and the API moves those into the archive (api.ts) before projecting.
    if (key === ACCOUNT_STORAGE_KEY && object(clean)) { const { pulls: _pulls, ...snapshot } = clean; clean = snapshot; }
    if (key === OTHER_ACCOUNTS_KEY && object(clean)) clean = Object.fromEntries(Object.entries(clean).map(([server, account]) => {
      const { pulls: _pulls, ...snapshot } = account as Record<string, unknown>; return [server, snapshot];
    }));
    output[key] = gameSync ? clean : personalProjection(key, clean);
  }
  return output;
}

/** Used both when permission is withdrawn and before collecting browser data. */
export function personalData(data: CloudData): CloudData {
  return validateCloudData(Object.fromEntries(Object.entries(data).filter(([key]) => !GAME_KEYS.has(key))), false);
}

export function collectCloudData(storage: Pick<Storage, 'getItem'>, gameSync: boolean, personalSync = true): CloudData {
  const data: CloudData = {};
  for (const key of CLOUD_KEYS) {
    if (!gameSync && GAME_KEYS.has(key)) continue;
    if (!personalSync && !GAME_KEYS.has(key)) continue;
    const raw = key === materialKey ? materialSnapshot(storage)
      : key === READER_SETTINGS_KEY ? readerSettingsSnapshot(storage) : storage.getItem(key);
    if (raw === null) continue;
    try {
      data[key] = JSON.parse(raw);
      // Exclude the separate archive (and, on a record an older build wrote, the rows it still
      // carries) before enforcing the snapshot's byte budget.
      if (key === ACCOUNT_STORAGE_KEY && object(data[key])) delete (data[key] as Record<string, unknown>).pulls;
      if (key === OTHER_ACCOUNTS_KEY && object(data[key])) for (const account of Object.values(data[key] as Record<string, unknown>)) if (object(account)) delete account.pulls;
    }
    catch {
      // Several existing preferences use plain localStorage strings.
      if (PLAIN_STRINGS.has(key)) data[key] = raw;
      else throw new CloudDataError('save.unreadable', 'A browser save could not be read. Export your data before syncing.');
    }
    if (key === loadoutKey) {
      const rows = compactLoadouts(data[key]);
      if (!rows) throw new CloudDataError('save.invalidLoadouts', 'Invalid Endfield loadouts.');
      if (!fitsLoadouts(rows)) throw new CloudDataError('save.loadoutLimit', 'Export a backup and reduce your Endfield loadouts to 100 builds or fewer within 48 KB to resume sync.');
      if (rows.length) data[key] = rows;
      else delete data[key];
    }
  }
  return validateCloudData(data, gameSync, personalSync);
}

export function fingerprint(data: CloudData): string {
  const sorted = (value: unknown): unknown => Array.isArray(value) ? value.map(sorted)
    : object(value) ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])])) : value;
  return JSON.stringify(sorted(data));
}

/** Explicit restore replaces supported sections, including deleted sections. It never
 * touches Yostar credentials. The caller remounts the page, keeping the player alive. */
export function restoreCloudData(data: CloudData, gameSync: boolean, storage: Storage = window.localStorage, personalSync = true): void {
  const valid = validateCloudData(data, gameSync, personalSync);
  const keys = CLOUD_KEYS.filter(key => GAME_KEYS.has(key) ? gameSync : personalSync);
  // Old plans and split reader preferences must not reappear after a deletion.
  const replace = personalSync ? [...keys, ...legacyMaterialKeys, ...legacyReaderKeys, ...legacyReplyKeys(storage)] : keys;
  const previous = replace.map(key => [key, storage.getItem(key)] as const);
  const backup: ParsedBackup = { savedAt: null, stores: [] };
  for (const key of keys) {
    if (!Object.hasOwn(valid, key)) continue;
    const store = BACKUP_STORES.find(s => s.key === key);
    const value = key === loadoutKey ? expandLoadouts(valid[key]) : valid[key];
    backup.stores.push({ key, label: key, raw: PLAIN_STRINGS.has(key) ? String(value) : JSON.stringify(value), event: store?.event ?? null });
  }
  try {
    for (const key of replace) storage.removeItem(key);
    applyBackup(backup, storage, null);
  } catch (error) {
    for (const [key, raw] of previous) { if (raw === null) storage.removeItem(key); else storage.setItem(key, raw); }
    throw error;
  }
  // The music lists were replaced, or removed when the copy has none: the Endfield hand-over's
  // taken payloads no longer stand for what is here (applyBackup does this only for stores written).
  if (replacesHandoverLists(keys)) forgetHandoversTaken(storage);
  if (typeof window !== 'undefined' && storage === window.localStorage) {
    // Include deleted sections: consumers must read the new empty/default value too.
    for (const key of keys) window.dispatchEvent(new StorageEvent('storage', { key, storageArea: window.localStorage }));
    for (const event of new Set(BACKUP_STORES.filter(s => keys.includes(s.key)).map(s => s.event).filter(Boolean))) window.dispatchEvent(new Event(event!));
    const theme = storage.getItem('theme') === 'light' ? 'light' : 'dark';
    if (theme === 'light') document.documentElement.setAttribute('data-theme', theme);
    else document.documentElement.removeAttribute('data-theme');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', EDITION_COLOR[document.documentElement.dataset.edition === 'endfield' ? 'endfield' : 'arknights'][theme]);
    window.dispatchEvent(new Event(CLOUD_RESTORED_EVENT));
  }
}

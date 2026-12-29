import { validateMediaDelivery } from '../../lib/assets/mediaDelivery.mjs';

/** Code-owned entrance packs (event-transitions) and 3D dorm scenes (dorm-scenes) use only
 * their own subtrees. Keep their whole subtree, including nested textures/audio and shared
 * runtime files. A revision also used by a broad game-data catalogue must retain its complete
 * map. Physical targets never change. */
const ASSET_BASE_RE = /^https:\/\/(?:assets\.arkpedia\.net|raw\.githubusercontent\.com)\/arkpedia\/([^/]+)\/([a-f0-9]{40})\/$/;

function rebaseScopedGroups(native, groups) {
  const counts = new Map();
  const resolved = [];
  for (const group of groups) {
    const target = Object.hasOwn(native.overrides, group) ? native.overrides[group] : native.baseRevision;
    resolved.push([group, target]);
    counts.set(target, (counts.get(target) ?? 0) + 1);
  }
  let nextBase = native.baseRevision;
  let bestCount = -1;
  for (const [target, count] of counts) {
    if (count > bestCount) { bestCount = count; nextBase = target; }
  }
  const nextOverrides = Object.fromEntries(resolved.filter(([, target]) => target !== nextBase));
  return { ...native, baseRevision: nextBase, overrides: nextOverrides };
}

export function bundledMediaMap(repository, revision, native, { entrances, dormScenes, fullReferences, imageRoots }) {
  validateMediaDelivery({ [repository]: { [revision]: native } });
  const key = `${repository}/${revision}`;
  if (fullReferences.has(key)) return native;
  const roots = imageRoots?.get(key);
  if (roots?.size) {
    // A v2 file can live at a third revision, independent of both its folder
    // and the base. Keep both layers for every directory under a declared root.
    const scoped = groups => Object.fromEntries(Object.entries(groups)
      .filter(([group]) => roots.has(group.split('/', 1)[0])));
    const result = { ...native, overrides: scoped(native.overrides) };
    if (native.version === 2) {
      result.files = {};
      for (const [target, groups] of Object.entries(native.files)) {
        const kept = scoped(groups);
        if (Object.keys(kept).length) result.files[target] = kept;
      }
    }
    return result;
  }
  const entranceBase = ASSET_BASE_RE.exec(entrances?.baseUrl ?? '');
  const scopedEntrances = Boolean(entranceBase && entranceBase[1] === repository && entranceBase[2] === revision
    && Array.isArray(entrances.entries) && entrances.entries.length > 0
    && entrances.entries.every(entry => typeof entry.folder === 'string'
      && /^event-transitions\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(entry.folder)));
  const dormBase = ASSET_BASE_RE.exec(dormScenes?.baseUrl ?? '');
  const scopedDorm = Boolean(dormBase && dormBase[1] === repository && dormBase[2] === revision
    && Array.isArray(dormScenes.themes) && dormScenes.themes.length > 0
    && dormScenes.themes.every(theme => typeof theme === 'string' && /^[a-zA-Z0-9_-]+$/.test(theme)));
  if (!scopedEntrances && !scopedDorm) return native;
  if (scopedDorm && !scopedEntrances) {
    // Re-base onto the most common physical revision across dorm-scenes/* so uniform
    // dorm snapshots collapse to an empty overrides map without changing any resolution.
    const groups = new Set(['dorm-scenes', ...dormScenes.themes.map(theme => `dorm-scenes/${theme}`)]);
    for (const group of Object.keys(native.overrides)) {
      if (group === 'dorm-scenes' || group.startsWith('dorm-scenes/')) groups.add(group);
    }
    return rebaseScopedGroups(native, groups);
  }
  if (scopedEntrances && !scopedDorm) {
    // Re-base onto the most common physical revision across declared event-transitions/*
    // groups so shared entrance revisions stay well under the 64 KB delivery budget.
    const groups = new Set(['event-transitions', 'event-transitions/runtime']);
    for (const entry of entrances.entries) {
      groups.add(entry.folder);
      for (const { suffix } of entry.variants ?? []) {
        if (suffix && !suffix.startsWith('/')) groups.add(`${entry.folder}/${suffix}`);
      }
    }
    for (const group of Object.keys(native.overrides)) {
      if (group === 'event-transitions' || group.startsWith('event-transitions/')) groups.add(group);
    }
    return rebaseScopedGroups(native, groups);
  }
  const prefixes = [];
  if (scopedEntrances) prefixes.push('event-transitions');
  if (scopedDorm) prefixes.push('dorm-scenes');
  return { ...native, overrides: Object.fromEntries(Object.entries(native.overrides)
    .filter(([group]) => prefixes.some(prefix => group === prefix || group.startsWith(`${prefix}/`)))) };
}

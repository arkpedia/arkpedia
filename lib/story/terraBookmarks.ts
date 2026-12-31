/** Persistent map pins. Layer visibility, searches and filters stay per tab. */
export const TERRA_BOOKMARKS_KEY = 'arkpedia.terra.bookmarks.v1';
export const TERRA_BOOKMARKS_EVENT = 'arkpediaTerraBookmarksChanged';
export type TerraBookmarks = { stories: string[]; places: string[] };

function ids(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(id => typeof id === 'string' && /^[a-z0-9_:.-]{1,179}$/i.test(id)
    && id !== 'prototype' && !Object.hasOwn(Object.prototype, id)) && new Set(value).size === value.length;
}

export function parseTerraBookmarks(raw: string | null): TerraBookmarks | null {
  if (!raw || raw.length > 64 * 1024) return null;
  try {
    const value = JSON.parse(raw);
    if (!ids(value?.stories) || !ids(value?.places) || Object.keys(value).length !== 2) return null;
    return value;
  } catch { return null; }
}

/**
 * Carrying a reader's music lists from the Arkpedia Endfield site to the one Sound Archive on
 * www (2026-12-15, docs/features/endfield.md "Music").
 *
 * Endfield's site had a player of its own from 2026-12-14 to 2026-12-15, which kept its favourites
 * and playlists under its own keys ('endfield:' and the name; before 2026-12-14 the shared player
 * wrote the plain names there). Its player is gone, so those lists are frozen. Its /music and
 * /music/discover now gather them (collectEndfieldLists), put them in the address's fragment in
 * the playlist dialog's "Export all" format (Favourites as its fixed-id playlist), and send the
 * reader on to www (handoverUrl). Every visit sends them: nothing is deleted there and nothing
 * marks them sent, so a reader who said "Not now" is asked again next time, and one who cleared
 * www's storage can bring them back.
 *
 * On www, the music pages read the fragment once (readHandoverFragment) and take it out of the
 * address; it is untrusted, so it is capped, parsed by the playlist import's parser, and only songs
 * in the catalogue are kept (keepCatalogueSongs). A payload www already took (its hash in
 * MUSIC_HANDOVER_TAKEN_KEY), or one that adds nothing, says nothing; otherwise the reader is asked
 * (components/music/MusicArrival.tsx), and Add merges through the playlist import's own path
 * (lib/music/musicPlaylists.ts planPlaylistImport, savePlaylists). A taken payload stands for the
 * lists it added only while they are there: whatever replaces this browser's playlists or
 * favourites wholesale (a cloud restore, a backup or a playlist file imported from the Account
 * page) forgets every taken payload (forgetHandoversTaken), so the next visit from the Endfield
 * site offers whatever that left out.
 *
 * Not carried: the queue, the resume point, the volume, the no-autoplay list and the settings.
 * This is the only module that names the 'endfield:' keys.
 */
import { editionHref } from '@/lib/edition/routes';
import { MUSIC_FAVORITES_KEY } from './musicFavorites';
import {
  FAVORITES_PLAYLIST_ID, MUSIC_PLAYLISTS_KEY, mergePlaylists, parsePlaylistFile, readPlaylists, validatePlaylists, type MusicPlaylist,
} from './musicPlaylists';

/** The fragment's name: `#music-handover=<base64url JSON>`. */
export const HANDOVER_FRAGMENT = 'music-handover';
/** The longest payload an address carries here (encoded): a few thousand songs. Larger lists are
 *  offered as an "Export all" file instead, which the playlist dialog imports. */
export const HANDOVER_MAX_ENCODED = 256 * 1024;
/** www: the payloads already taken, newest last (hashes, not the lists). Not part of the cloud
 *  save or the backup: it only stops the question repeating in this browser. */
export const MUSIC_HANDOVER_TAKEN_KEY = 'musicHandoverTaken';
const TAKEN_KEPT = 20;

/** The Endfield site's two libraries in its own origin: its own player's ('endfield:'), and the
 *  shared player's from before 2026-12-14 (the plain names). */
const ENDFIELD_LIBRARY_PREFIXES = ['endfield:', ''] as const;

type Reader = Pick<Storage, 'getItem'>;

/** Every list the Endfield site's storage holds, its own player's first: Favourites (the union
 *  of both libraries' hearts) and each playlist once (the playlist import's rules: a list with the
 *  same name and songs is one list). Unreadable stores read as empty. */
export function collectEndfieldLists(storage: Reader): MusicPlaylist[] {
  // Deterministic ids for a clash between the two libraries, so the same lists make the same
  // payload on every visit (www recognises it by its hash).
  let next = 0;
  const newId = () => `endfield-${++next}`;
  let lists: MusicPlaylist[] | null = null;
  for (const library of readLibraries(storage)) lists = lists ? mergePlaylists(lists, library, newId).playlists : library;
  return lists ?? [];
}

/** Each of the Endfield site's libraries that is readable, its own player's first. */
function readLibraries(storage: Reader): MusicPlaylist[][] {
  return ENDFIELD_LIBRARY_PREFIXES.flatMap(prefix => {
    try {
      return [readPlaylists({ getItem: key => storage.getItem(prefix + key) })];
    } catch {
      return [];
    }
  });
}

/** Whether the lists hold anything to send: a favourite, or a playlist of the reader's. */
export function hasLists(lists: readonly MusicPlaylist[]): boolean {
  return lists.some(list => list.id !== FAVORITES_PLAYLIST_ID || list.tracks.length > 0);
}

function base64url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function fromBase64url(value: string): string {
  const binary = atob(value.replaceAll('-', '+').replaceAll('_', '/'));
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

/** The lists as the fragment carries them: the "Export all" file, compact, base64url (UTF-8, so a
 *  playlist named in Japanese or Korean survives). */
export function encodeHandover(lists: MusicPlaylist[]): string {
  return base64url(JSON.stringify({ kind: 'arkpedia-music-playlists', version: 1, playlists: validatePlaylists(lists) }));
}

/** The lists a fragment value carries, or null for anything that is not a readable payload. */
export function decodeHandover(encoded: string): MusicPlaylist[] | null {
  if (!encoded || encoded.length > HANDOVER_MAX_ENCODED || !/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
  try {
    return parsePlaylistFile(fromBase64url(encoded));
  } catch {
    return null;
  }
}

/** Where an Endfield music address continues on www, in its Endfield pages (lib/edition/routes.ts):
 *  the same view, the search and the facet, and the former ?album= and ?view=albums as Discover's
 *  album facet. */
export function handoverPath(path: string, search: string): string {
  const from = new URLSearchParams(search);
  const to = new URLSearchParams();
  let target = path.replace(/\/$/, '') === '/music/discover' ? '/music/discover' : '/music';
  const album = from.get('album');
  if (target === '/music' && (album !== null || from.get('view') === 'albums')) {
    target = '/music/discover';
    if (album) to.set('facet', 'album:' + album);
    else if (from.get('q')) to.set('q', from.get('q')!);
  } else if (target === '/music/discover') {
    for (const name of ['q', 'facet']) if (from.get(name)) to.set(name, from.get(name)!);
  } else {
    const view = from.get('view');
    if (view === 'library' || view === 'tracks') to.set('view', 'library');
    else if (view === 'player' || view === 'queue') to.set('view', view);
    if (from.get('q')) to.set('q', from.get('q')!);
  }
  const query = to.toString();
  return editionHref('endfield', query ? `${target}?${query}` : target);
}

/** `files`: the lists to offer as playlist files, one file each, when they cannot go in the address. */
export type Handover = { kind: 'redirect'; url: string } | { kind: 'tooLarge'; url: string; files: MusicPlaylist[][] };

/** Where the Endfield page sends the reader, with their lists when they have any; lists too
 *  large for an address stay for the page to offer as a file. `base` is www's origin
 *  (EDITION_URL.arknights). */
export function handoverUrl(base: string, path: string, search: string, lists: MusicPlaylist[]): Handover {
  const url = new URL(handoverPath(path, search), base).href;
  if (!hasLists(lists)) return { kind: 'redirect', url };
  const encoded = encodeHandover(lists);
  if (encoded.length > HANDOVER_MAX_ENCODED) return { kind: 'tooLarge', url, files: [lists] };
  return { kind: 'redirect', url: `${url}#${HANDOVER_FRAGMENT}=${encoded}` };
}

/** The Endfield page's hand-over from its storage (null: refused, so nothing to carry). Two
 *  libraries that together go over the playlist limits (200 playlists, 50,000 songs) cannot be
 *  one payload, nor one file: the page then offers each library as its own file, never a bare
 *  redirect that leaves them behind without a word. */
export function endfieldHandover(base: string, path: string, search: string, storage: Reader | null): Handover {
  if (!storage) return handoverUrl(base, path, search, []);
  try {
    return handoverUrl(base, path, search, collectEndfieldLists(storage));
  } catch {
    return { kind: 'tooLarge', url: new URL(handoverPath(path, search), base).href, files: readLibraries(storage).filter(hasLists) };
  }
}

/** www: the payload in an address's fragment (`location.hash`), or null. */
export function readHandoverFragment(hash: string): string | null {
  const prefix = `#${HANDOVER_FRAGMENT}=`;
  return hash.startsWith(prefix) ? hash.slice(prefix.length) : null;
}

/** The payload's fingerprint (FNV-1a, 64 bits as two 32-bit halves): enough to know it again. */
export function handoverHash(encoded: string): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ encoded.length;
  for (let i = 0; i < encoded.length; i++) {
    const code = encoded.charCodeAt(i);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b ^ code ^ (a >>> 7), 0x85ebca6b) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

/** The stores that, replaced, take the handed-over lists with them. */
const HANDOVER_LIST_KEYS: readonly string[] = [MUSIC_PLAYLISTS_KEY, MUSIC_FAVORITES_KEY];

/** Whether writing (or removing) these stores replaces the lists a hand-over added. */
export function replacesHandoverLists(keys: Iterable<string>): boolean {
  for (const key of keys) if (HANDOVER_LIST_KEYS.includes(key)) return true;
  return false;
}

/** Forget every payload taken, after this browser's lists were replaced: the lists they added may
 *  be gone, and the next hand-over then asks for whatever is missing (or, if nothing is, says
 *  nothing, as for any payload that adds nothing). A storage that cannot remove keeps them. */
export function forgetHandoversTaken(storage: Partial<Pick<Storage, 'removeItem'>>): void {
  try { storage.removeItem?.(MUSIC_HANDOVER_TAKEN_KEY); } catch { /* Refused: as before. */ }
}

function takenHashes(storage: Reader): string[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(MUSIC_HANDOVER_TAKEN_KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((hash): hash is string => typeof hash === 'string') : [];
  } catch {
    return [];
  }
}

export function handoverTaken(storage: Reader, hash: string): boolean {
  return takenHashes(storage).includes(hash);
}

export function recordHandoverTaken(storage: Pick<Storage, 'getItem' | 'setItem'>, hash: string): void {
  try {
    const kept = takenHashes(storage).filter(item => item !== hash);
    storage.setItem(MUSIC_HANDOVER_TAKEN_KEY, JSON.stringify([...kept, hash].slice(-TAKEN_KEPT)));
  } catch { /* Refused: the reader is asked again next time, and Add then adds nothing. */ }
}

/** The lists with only the songs this catalogue has (`known`, its track ids). A playlist that
 *  had songs and keeps none is left out; one the reader left empty is carried as it is. */
export function keepCatalogueSongs(lists: MusicPlaylist[], known: ReadonlySet<string>): MusicPlaylist[] {
  return lists.flatMap(list => {
    const tracks = list.tracks.filter(id => known.has(id));
    return list.id === FAVORITES_PLAYLIST_ID || tracks.length || !list.tracks.length ? [{ ...list, tracks }] : [];
  });
}

/** A conservative exclusion list for Stream-safe mode, not a statement about ownership
 * or a guarantee that other recordings cannot receive claims. Keep this separate from
 * the catalogue's source flags. Explicit recording corrections apply to older releases too.
 */
const FLAGGED_ARTISTS = [
  // Added 2026-11-03 at the maintainer's request after a YouTube Studio report for
  // Perish in Frost, Light and Shadow, Lungmen and Catastrophe. The artist-wide rule
  // is precautionary; the report does not establish claims on every recording.
  ['Yuki Hayashi', 'Hayashi Yuki', '林ゆうき'],
  // Lead artists/performers of existing catalogue exclusions. Broader rules are
  // maintainer-requested precautions, not claims about every collaborator.
  ['DJ Okawari'], ['Ai Ninomiya'], ['Kaori Sawada'], ['Low Roar'], ['Stephanie'],
  ['AIYUE'], ['Rina'], ['Mili'],
  // Maintainer-reported So Long, Adele lobby claims (Misty Memory).
  ['ZOEE'],
  // Additional maintainer-selected artist exclusions, including Ultra's
  // End Like This collaborators. Apply to future credited recordings too.
  ['ReoNa'], ['STARSET'], ['Steve Aoki'], ['Yellow Claw'], ['RUNN'], ['MONKEY MAJIK'],
] as const;

// Older compact catalogues omit performer credits. Keep the reported recording
// family excluded there too, without flagging every song by its other composers.
const FLAGGED_CIDS = new Set([
  '048708', '306816', '880333', // Misty Memory (ZOEE)
  '514546', '048703', // Fleeting Wish recordings (Kaori Sawada)
]);
const FLAGGED_VIDEOS = new Set(['585ac0amIH4', 'd5q1_S6lI-0', 'plsjnAiPzl8']);

function normalizeName(name: string): string {
  return name.normalize('NFKD').replace(/\p{M}/gu, '').replace(/\s+/g, '').toLowerCase();
}

const flaggedNames = new Set(FLAGGED_ARTISTS.flatMap(names => names.map(normalizeName)));

/** An editor's verdict on one recording, from the admin Music tab (lib/dashboard/musicStreamSafeStore.ts):
 *  'blocked' keeps it out of Stream-safe mode, 'cleared' lets it play there, whatever the rules
 *  below and the catalogue's own flag say. Songs with no verdict follow the rules. */
export type StreamSafeVerdict = 'blocked' | 'cleared';
/** Verdicts by track id (lib/music/trackId.ts): the YouTube video id, or msr:<cid>. */
export type StreamSafeOverrides = Readonly<Record<string, StreamSafeVerdict>>;
/** The built-in rules alone. Passed where a flag is baked into a published file (the catalogue,
 *  the albums), which the editors' verdicts are applied on top of when it is read. */
export const BUILT_IN_RULES_ONLY: StreamSafeOverrides = Object.freeze({});

export interface ClaimRiskSong {
  /** The track id where the caller has one (a catalogue row, a queue entry). */
  id?: string;
  trackId?: string;
  songId?: string;
  cid?: string;
  videoId?: string | null;
  copyright?: boolean;
  artist?: string | null;
  composer?: string | null;
  credits?: readonly { names: readonly string[] }[];
}

/** The song's track id, as lib/music/trackId.ts names it, or null when it carries none. */
export function claimRiskTrackId(song: ClaimRiskSong): string | null {
  if (song.id) return song.id;
  if (song.trackId) return song.trackId;
  if (song.videoId) return song.videoId;
  const cid = song.cid ?? song.songId;
  return cid && /^\d{1,12}$/.test(cid) ? `msr:${cid}` : null;
}

/** The editors' verdict on this song, if any: by its track id, or by its Monster Siren id, so a
 *  verdict on a recording also covers the same recording listed with no YouTube upload. */
export function streamSafeVerdict(song: ClaimRiskSong, overrides: StreamSafeOverrides): StreamSafeVerdict | null {
  const id = claimRiskTrackId(song);
  const cid = song.cid ?? song.songId;
  return (id ? overrides[id] : undefined) ?? (cid ? overrides[`msr:${cid}`] : undefined) ?? null;
}

export type ClaimRiskReason = 'catalogue-flag' | 'cleared-recording' | 'listed-recording' | 'listed-video' | 'flagged-artist';

/** Why the built-in rules flag (or clear) a song, for the admin Music tab. Empty: no rule applies. */
export function claimRiskReasons(song: ClaimRiskSong): { reason: ClaimRiskReason; detail?: string }[] {
  const cid = song.cid ?? song.songId;
  if (cid === '514540' || cid === '779499' || song.videoId === 'SVeYo5pUnY4' || song.videoId === 'nZ1DIbAWu10') return [{ reason: 'cleared-recording' }];
  const reasons: { reason: ClaimRiskReason; detail?: string }[] = [];
  if (song.copyright) reasons.push({ reason: 'catalogue-flag' });
  if (FLAGGED_CIDS.has(cid ?? '')) reasons.push({ reason: 'listed-recording' });
  if (FLAGGED_VIDEOS.has(song.videoId ?? '')) reasons.push({ reason: 'listed-video' });
  const artist = flaggedArtist(song);
  if (artist) reasons.push({ reason: 'flagged-artist', detail: artist });
  return reasons;
}

function flaggedArtist(song: ClaimRiskSong): string | null {
  const names = [song.artist, song.composer, ...(song.credits ?? []).flatMap(credit => credit.names)];
  for (const name of names) {
    if (typeof name !== 'string') continue;
    const hit = name.split(/[,;·&/]|\s+(?:and|feat\.?|featuring|with)\s+/iu).find(part => flaggedNames.has(normalizeName(part)));
    if (hit) return hit.trim();
  }
  return null;
}

/** Whether Stream-safe mode leaves the song out. `overrides` is required: every list that decides
 *  this must apply the editors' verdicts, or the queue and the Library disagree. Pass
 *  BUILT_IN_RULES_ONLY only where the answer is baked into a file the verdicts are applied over. */
export function hasMusicClaimRisk(song: ClaimRiskSong, overrides: StreamSafeOverrides): boolean {
  const verdict = streamSafeVerdict(song, overrides);
  if (verdict) return verdict === 'blocked';
  // The maintainer cleared both Miss You recordings. Older catalogues baked the
  // ZOEE artist rule into their copyright flag, including rows with no credits.
  const cid = song.cid ?? song.songId;
  if (cid === '514540' || cid === '779499' || song.videoId === 'SVeYo5pUnY4' || song.videoId === 'nZ1DIbAWu10') return false;
  if (song.copyright) return true;
  if (FLAGGED_CIDS.has(song.cid ?? song.songId ?? '') || FLAGGED_VIDEOS.has(song.videoId ?? '')) return true;
  return flaggedArtist(song) !== null;
}

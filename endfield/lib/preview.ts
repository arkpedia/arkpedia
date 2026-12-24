import type { OfficialBroadcast } from '@/lib/home/officialBroadcasts';
import type { HomeProps } from './pageData';
import type { NewsPost } from './news';
import { versionUpdate, type VersionVideo } from './versions';

type Row = HomeProps['patches'][number];
const words = (s: string) => ' ' + s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
const compare = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

/** A reveal during an older programme (e.g. "New Version & 2.0 Reveal")
 * doesn't identify the new version's own preview. */
function program(item: OfficialBroadcast, patches: Row[]): VersionVideo | null {
  if (item.game !== 'endfield' || item.region !== 'global' || item.source !== 'endfield-global' ||
    !/\b(?:special program(?:me)?|preview|live\s?stream|special broadcast)\b/i.test(item.title) ||
    /\b(?:trailer|teaser)\b/i.test(item.title)) return null;
  const youtubeId = /^https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})$/.exec(item.url)?.[1];
  if (!youtubeId || item.id !== `youtube:${youtubeId}`) return null;
  const versions = new Set([...item.title.matchAll(/\b(?:version|ver\.?|v)\s*(\d+\.\d+)\b/gi)].map(m => m[1]));
  for (const patch of patches) if (patch.title && words(item.title).includes(words(patch.title))) versions.add(patch.version);
  if (versions.size !== 1) return null;
  return { version: [...versions][0], kind: 'livestream', youtubeId, startsAt: item.startsAt };
}

// The checker also retains completed broadcasts. Keep the replay available until
// the matching guide or official news arrives, regardless of the scheduled hour.
export function homeVersions(patches: Row[], broadcasts: OfficialBroadcast[], news: NewsPost[]) {
  const rows = new Map(patches.map(p => [p.version, p]));
  const latest = patches.find(p => p.published)?.version;
  const found = new Map<string, VersionVideo[]>();
  for (const item of broadcasts) {
    const video = program(item, patches);
    if (!video || (latest && compare(video.version, latest) <= 0)) continue;
    found.set(video.version, [...(found.get(video.version) ?? []), video]);
  }
  for (const [version, candidates] of found) {
    const row = rows.get(version);
    // An editorial selection pins the ID. Its scheduled time can still move.
    const video = row?.video ? candidates.find(v => v.youtubeId === row.video?.youtubeId)
      : candidates.length === 1 ? candidates[0] : null;
    if (video) rows.set(version, { version, title: '', image: '', published: false, ...row, video });
  }
  return [...rows.values()].filter(row => row.published || (row.video && (!latest || compare(row.version, latest) > 0)))
    .sort((a, b) => compare(b.version, a.version))
    .map(row => ({ ...row, update: row.published ? null : versionUpdate(row.title || `Version ${row.version}`, news) }));
}

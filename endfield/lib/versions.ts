import type { NewsPost } from './news';
import { endOf, startOf, statusOf, type Version } from './calendar';
import type { Server } from './server';

// Dotted paths below /endfield/ are media URLs on the main site.
export const versionSlug = (version: string) => version.replaceAll('.', '-');
export const versionPath = (version: string) => `/versions/${encodeURIComponent(versionSlug(version))}`;

export interface VersionVideo {
  version: string;
  youtubeId: string;
  kind: 'livestream' | 'preview' | 'trailer';
  startsAt?: string;
}

export const previewPath = (video: VersionVideo) => `/endfield/previews/${video.youtubeId}.webp`;
export const videoThumbnail = (video: VersionVideo, hasArt?: (path: string) => boolean) =>
  hasArt?.(previewPath(video)) ? previewPath(video) : `https://i.ytimg.com/vi/${video.youtubeId}/hqdefault.jpg`;

// A broadcast announcement isn't the update. Prefer the notes, even when a
// lower-priority article was pinned or published later.
const updateKinds = [
  'Version Update Notes', 'Version Pre-Download & Update Notice',
  'Version Update & Maintenance Preview', 'New Version Guide Page Release Details',
];
const normalize = (text: string) => text.replaceAll('’', "'").toLowerCase().trim();
export function versionUpdate(title: string, posts: NewsPost[]) {
  for (const kind of updateKinds) {
    const expected = normalize(`[${title}] ${kind}`);
    const match = posts.find(post => normalize(post.title) === expected);
    if (match) return match;
  }
  return null;
}

export interface Highlight { title: string; description: string }

/** Editorial additions only. A rerun or an earlier rate-up is not a new operator. */
export interface Patch {
  version: string;
  notice: string;
  start?: string;
  end?: string;
  operators: string[];
  weapons: string[];
  areas: string[];
  bosses?: string[];
  stories: (Highlight & { imageId?: string })[];
  highlights: Highlight[];
}

/** Upcoming activities first, followed by those ending soonest. History reads in launch order.
 * Banners have a separate timeline on the calendar. */
export function activities(schedule: Version, server: Server, now: number) {
  const historical = now >= Date.parse(schedule.end);
  const order = { upcoming: 0, live: 1, ended: 2 };
  return schedule.entries.filter(x => x.group === 'event' || x.group === 'gameplay')
    .sort((a, b) => {
      if (historical) return startOf(a, server) - startOf(b, server);
      const left = statusOf(a, server, now);
      const right = statusOf(b, server, now);
      return order[left] - order[right] ||
        (left === 'live' && ((endOf(a, server) ?? Infinity) - (endOf(b, server) ?? Infinity))) ||
        startOf(a, server) - startOf(b, server);
    });
}

/**
 * An event's official videos, as the official-videos stage files them in data/event-videos.json
 * (scripts/sync/sync-official-videos.mjs; scripts/sync/event-videos.mjs says which upload goes to
 * which event). Client-safe: the PVs tab reads the labels.
 */

/** What an upload is, read from its official title (event-videos.mjs videoKind). */
export type EventVideoKind = 'trailer' | 'animation' | 'teaser' | 'operator' | 'music' | 'special' | 'gameplay' | 'video';

export type EventVideoPlatform = 'youtube' | 'bilibili';
export type EventVideoVoice = 'cn' | 'jp';
export type EventVideoRegion = 'EN' | 'CN';

export interface EventVideo {
  videoId: string;
  /** The title the official channel gave it. */
  title: string;
  kind: EventVideoKind;
  /** When the channel published it, an ISO instant. */
  published: string;
  creator?: string;
  startSeconds?: number;
  manuallyAdded?: true;
  /** The run it was released for: a rerun's page lists its first run's videos too, and the first
   *  run's its rerun's. Absent from a release compiled before reruns shared them. */
  run?: EventVideoRun;
  /** Video host platform; defaults to 'youtube' when absent. */
  platform?: EventVideoPlatform;
  /** Bilibili BV ID for CN PVs when platform is 'bilibili'. */
  bvid?: string;
  /** Explicit external watch URL (e.g. Bilibili video page). */
  url?: string;
  /** Voiceover language for CN PVs ('cn' or 'jp'). */
  voice?: EventVideoVoice;
  /** Region origin ('EN' or 'CN'). */
  region?: EventVideoRegion;
}

export const VIDEO_VOICE_LABELS: Record<EventVideoVoice, string> = {
  cn: 'CN Voice',
  jp: 'JP Voice',
};

export type EventVideoRun = 'launch' | 'rerun';

/** Each run as the tab names it, shown only on a page that lists another run's videos. */
export const VIDEO_RUN_LABELS: Record<EventVideoRun, string> = { launch: 'Launch', rerun: 'Rerun' };

export interface EventVideosFile {
  events: Record<string, EventVideo[]>;
}

/** Each kind as the tab names it. The keys are quoted: audit:styles reads a bare `animation:`
 *  in a TS object as an inline animation style (scripts/audits/audit-motion.mjs). */
export const VIDEO_KIND_LABELS: Record<EventVideoKind, string> = {
  'trailer': 'Official trailer',
  'animation': 'Animation PV',
  'teaser': 'Teaser',
  'operator': 'Operator PV',
  'music': 'Music video',
  'special': 'Special',
  'gameplay': 'Gameplay',
  'video': 'Video',
};

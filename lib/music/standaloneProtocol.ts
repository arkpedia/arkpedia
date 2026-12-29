import type { MusicGames } from './songFilter';

export const STANDALONE_MAX_TRACKS = 2000;
export type StandaloneKeys = { source: string; dock: string };
export type StandaloneRepeat = 'off' | 'all' | 'one';
export type StandaloneSettings = {
  /** Older links omitted this and only played Monster Siren audio. */
  games?: MusicGames;
  tracks: string[];
  streamSafe: boolean;
  shuffle: boolean;
  repeat: StandaloneRepeat;
  volume: number;
};
export type StandaloneState = Omit<StandaloneSettings, 'tracks'> & {
  id: string | null;
  index: number;
  length: number;
  position: number;
  duration: number;
  playing: boolean;
  status: 'ready' | 'playing' | 'paused' | 'blocked' | 'loading' | 'error' | 'empty';
};
export type StandaloneAction =
  | { type: 'games'; value: MusicGames }
  | { type: 'play' | 'pause' | 'next' | 'previous' }
  | { type: 'volume' | 'seek' | 'track'; value: number }
  | { type: 'shuffle' | 'streamSafe'; value: boolean }
  | { type: 'repeat'; value: StandaloneRepeat };
export type StandaloneCommand = { seq: number; action: StandaloneAction };
export type StandaloneView = { version: number; ack: number; state: StandaloneState; settings?: StandaloneSettings; ageMs: number; online: boolean };

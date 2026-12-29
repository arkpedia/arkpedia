import type { StreamSafeOverrides } from './claimRisk';
import type { MusicCatalogueSong } from './musicCatalogue';
import { PLAYER_STATE, type MsrAudioEngine, type MsrEngineEvents } from './playbackEngine';
import { songAllowed, type MusicGames } from './songFilter';
import { isMsrTrackId, isStoredTrackId } from './trackId';
import type { StandaloneAction, StandaloneSettings, StandaloneState } from './standaloneProtocol';

type Track = Pick<MusicCatalogueSong, 'id' | 'cid'> & { game?: string };

/** Only the reviewed Endfield catalogue uses video. In particular, never turn
 * an Arknights video-only recording into a new provider on an existing link. */
export function standaloneSupported(song: Track | undefined): boolean {
  if (!song || !isStoredTrackId(song.id)) return false;
  return song.game === 'endfield' ? !isMsrTrackId(song.id) : !!song.cid && /^\d{1,12}$/.test(song.cid);
}

export function standalonePlayable(song: MusicCatalogueSong | undefined, games: MusicGames, streamSafe: boolean,
  overrides: StreamSafeOverrides): song is MusicCatalogueSong {
  return !!song && standaloneSupported(song)
    && songAllowed({ games, excludeCopyrighted: streamSafe, streamSafe: overrides }, song);
}

type Audio = Pick<MsrAudioEngine, 'playVideo' | 'pauseVideo' | 'stop' | 'loadVideoById' |
  'setVolume' | 'getCurrentTime' | 'getDuration' | 'seekTo'>;

/** The dock always addresses original playlist indices, even when the source skips unavailable
 * songs or shuffles. Only the source owns the play order, audio clock and end-of-song transition. */
export function createStandalonePlayback(settings: StandaloneSettings, previous: StandaloneState,
  catalogue: MusicCatalogueSong[], overrides: StreamSafeOverrides, createAudio: (events: MsrEngineEvents) => Audio,
  createVideo: (events: MsrEngineEvents) => Audio & { destroy(): void }) {
  const byId = new Map(catalogue.map(song => [song.id, song]));
  const songs = settings.tracks.map(id => byId.get(id));
  const state: StandaloneState & { games: MusicGames } = {
    ...previous, games: previous.games ?? settings.games ?? 'arknights', playing: false, status: 'ready',
  };
  let order: number[] = [];
  let loaded = false;
  let usingVideo = false;
  const events = (fromVideo: boolean): MsrEngineEvents => ({
    onAutoplayBlocked() { if (loaded && usingVideo === fromVideo) state.status = 'blocked'; },
    onError() { if (loaded && usingVideo === fromVideo) state.status = 'error'; },
    onStuck() { if (loaded && usingVideo === fromVideo) state.status = 'error'; },
    onState(value) {
      if (!loaded || usingVideo !== fromVideo) return;
      if (value === PLAYER_STATE.PLAYING) state.status = 'playing';
      if (value === PLAYER_STATE.BUFFERING) state.status = 'loading';
      if (value === PLAYER_STATE.PAUSED && state.status !== 'error') state.status = 'paused';
      if (value === PLAYER_STATE.ENDED) {
        const next = order[order.indexOf(state.index) + 1];
        if (state.repeat === 'one') select(state.index, true);
        else if (next !== undefined || state.repeat === 'all') select(next ?? order[0], true);
        else select(order[0], false);
      }
    },
  });

  const audio = createAudio(events(false));
  // The video adapter waits for a permitted Endfield load before contacting YouTube.
  const video = createVideo(events(true));
  const engine = () => usingVideo ? video : audio;

  function stop() {
    loaded = false;
    engine().stop();
  }

  function select(index: number, play: boolean) {
    const song = songs[index];
    if (!standalonePlayable(song, state.games, state.streamSafe, overrides)) return;
    state.index = index;
    state.id = song.id;
    const endfield = song.game === 'endfield';
    if (!play || endfield !== usingVideo) stop();
    if (play) {
      usingVideo = endfield;
      loaded = true;
      engine().setVolume(state.volume);
      state.status = 'loading';
      engine().loadVideoById({ videoId: song.id, cid: song.cid });
    } else {
      state.status = 'ready';
    }
  }

  function rebuild(initial: boolean) {
    order = songs.flatMap((song, i) => standalonePlayable(song, state.games, state.streamSafe, overrides) ? [i] : []);
    if (!order.length) {
      stop();
      state.index = 0;
      state.id = null;
      state.status = 'empty';
      return;
    }
    const keep = order.includes(state.index) && state.id === songs[state.index]?.id;
    if (state.shuffle) {
      // Pin the playing song when toggling shuffle. A fresh queue can start anywhere.
      if (keep && !initial) order.splice(order.indexOf(state.index), 1);
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      if (keep && !initial) order.unshift(state.index);
    }
    if (initial || !keep) {
      const resume = state.status === 'playing' || state.status === 'loading';
      select(keep && !state.shuffle ? state.index : order[0], resume);
    }
  }
  audio.setVolume(state.volume);
  rebuild(true);

  function command(action: StandaloneAction) {
    switch (action.type) {
      case 'volume':
        state.volume = action.value;
        engine().setVolume(state.volume);
        break;
      case 'games':
        if (state.games !== action.value) {
          state.games = action.value;
          rebuild(false);
        }
        break;
      case 'shuffle':
      case 'streamSafe':
        if (state[action.type] !== action.value) {
          state[action.type] = action.value;
          rebuild(false);
        }
        break;
      case 'repeat':
        state.repeat = action.value;
        break;
      case 'track':
        select(action.value, true);
        break;
      case 'next':
      case 'previous': {
        if (!order.length) break;
        const step = action.type === 'next' ? 1 : -1;
        select(order[(order.indexOf(state.index) + step + order.length) % order.length], true);
        break;
      }
      case 'seek':
        if (loaded && engine().getDuration() > 0) engine().seekTo(Math.min(action.value, engine().getDuration()), true);
        break;
      case 'pause':
        if (loaded) {
          engine().pauseVideo();
          state.status = 'paused';
        }
        break;
      case 'play':
        if (!loaded || state.status === 'error') select(state.index, true);
        else if (state.status !== 'playing' && state.status !== 'loading') {
          state.status = 'loading';
          engine().playVideo();
        }
    }
  }
  return {
    command,
    snapshot(): StandaloneState {
      return { ...state, playing: state.status === 'playing',
        position: loaded ? engine().getCurrentTime() : 0, duration: loaded ? engine().getDuration() : 0 };
    },
    track: () => songs[state.index],
    stop() {
      stop();
      video.destroy();
    },
  };
}

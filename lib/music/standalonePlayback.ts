import type { StreamSafeOverrides } from './claimRisk';
import type { MusicCatalogueSong } from './musicCatalogue';
import { PLAYER_STATE, type MsrAudioEngine, type MsrEngineEvents } from './playbackEngine';
import { songAllowed } from './songFilter';
import type { StandaloneAction, StandaloneSettings, StandaloneState } from './standaloneProtocol';

/** The source has no YouTube embed. Apply the player's Stream-safe rules, including editor verdicts. */
export function standalonePlayable(song: MusicCatalogueSong | undefined, streamSafe: boolean, overrides: StreamSafeOverrides):
  song is MusicCatalogueSong & { cid: string } {
  return !!song?.cid && /^\d{1,12}$/.test(song.cid)
    && songAllowed({ games: 'all', excludeCopyrighted: streamSafe, streamSafe: overrides }, song);
}

type Audio = Pick<MsrAudioEngine, 'playVideo' | 'pauseVideo' | 'stop' | 'loadVideoById' |
  'setVolume' | 'getCurrentTime' | 'getDuration' | 'seekTo'>;

/** The dock always addresses original playlist indices, even when the source skips unavailable
 * songs or shuffles. Only the source owns the play order, audio clock and end-of-song transition. */
export function createStandalonePlayback(settings: StandaloneSettings, previous: StandaloneState,
  catalogue: MusicCatalogueSong[], overrides: StreamSafeOverrides, createAudio: (events: MsrEngineEvents) => Audio) {
  const byId = new Map(catalogue.map(song => [song.id, song]));
  const songs = settings.tracks.map(id => byId.get(id));
  const state: StandaloneState = { ...previous, playing: false, status: 'ready' };
  let order: number[] = [];
  let loaded = false;
  const audio = createAudio({
    onAutoplayBlocked() { state.status = 'blocked'; },
    onError() { state.status = 'error'; },
    onStuck() { state.status = 'error'; },
    onState(value) {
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

  function select(index: number, play: boolean) {
    const song = songs[index];
    if (!standalonePlayable(song, state.streamSafe, overrides)) return;
    state.index = index;
    state.id = song.id;
    loaded = play;
    if (play) {
      state.status = 'loading';
      audio.loadVideoById({ videoId: song.id, cid: song.cid });
    } else {
      audio.stop();
      state.status = 'ready';
    }
  }

  function rebuild(initial: boolean) {
    order = songs.flatMap((song, i) => standalonePlayable(song, state.streamSafe, overrides) ? [i] : []);
    if (!order.length) {
      audio.stop();
      loaded = false;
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
        audio.setVolume(state.volume);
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
        if (loaded && audio.getDuration() > 0) audio.seekTo(Math.min(action.value, audio.getDuration()), true);
        break;
      case 'pause':
        if (loaded) {
          audio.pauseVideo();
          state.status = 'paused';
        }
        break;
      case 'play':
        if (!loaded || state.status === 'error') select(state.index, true);
        else if (state.status !== 'playing' && state.status !== 'loading') {
          state.status = 'loading';
          audio.playVideo();
        }
    }
  }
  return {
    command,
    snapshot(): StandaloneState {
      return { ...state, playing: state.status === 'playing',
        position: loaded ? audio.getCurrentTime() : 0, duration: loaded ? audio.getDuration() : 0 };
    },
    track: () => songs[state.index],
    stop: () => audio.stop(),
  };
}
